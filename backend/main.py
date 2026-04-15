import asyncio
import os
import platform
import queue
import socket
import subprocess
from collections import defaultdict
from contextlib import asynccontextmanager
from pathlib import Path

import yaml
from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

import database
import api_generator
import vulnerability
import auth_detector
from models import SessionCreate
from proxy_manager import flow_queue, ProxyManager


# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

DB_PATH = str(Path(__file__).parent / "traffic.db")

# ---------------------------------------------------------------------------
# Singletons
# ---------------------------------------------------------------------------

proxy_manager = ProxyManager()

# Maps session_id -> subprocess.Popen for the browser process
browser_processes: dict[int, subprocess.Popen] = {}

# Maps session_id -> list[WebSocket] for real-time streaming
active_connections: dict[int, list[WebSocket]] = defaultdict(list)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def find_free_port(start: int = 8080) -> int:
    """Find an available TCP port starting from `start`."""
    port = start
    while port < start + 100:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                port += 1
    raise RuntimeError("Could not find a free port in range")


async def launch_browser(url: str, proxy_port: int) -> subprocess.Popen | None:
    """Launch system browser with proxy settings."""
    env = os.environ.copy()
    env["http_proxy"] = f"http://127.0.0.1:{proxy_port}"
    env["https_proxy"] = f"http://127.0.0.1:{proxy_port}"

    if platform.system() == "Darwin":
        chrome_paths = [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ]
        for chrome_path in chrome_paths:
            if os.path.exists(chrome_path):
                proc = subprocess.Popen(
                    [
                        chrome_path,
                        f"--proxy-server=http://127.0.0.1:{proxy_port}",
                        "--ignore-certificate-errors",
                        "--new-window",
                        url,
                    ],
                    env=env,
                )
                return proc
        # Fallback: open with default browser (no proxy control)
        subprocess.Popen(["open", url])
        return None

    elif platform.system() == "Linux":
        subprocess.Popen(["xdg-open", url])
        return None

    elif platform.system() == "Windows":
        os.startfile(url)  # type: ignore[attr-defined]
        return None

    return None


async def broadcast_to_session(session_id: int, message: dict) -> None:
    dead = []
    for ws in active_connections[session_id]:
        try:
            await ws.send_json(message)
        except Exception:
            dead.append(ws)
    for ws in dead:
        try:
            active_connections[session_id].remove(ws)
        except ValueError:
            pass


async def queue_broadcast_loop() -> None:
    """Poll the mitmproxy flow queue and broadcast to WebSocket clients."""
    while True:
        try:
            msg = flow_queue.get_nowait()
            session_id = msg.get("data", {}).get("session_id")
            if session_id is not None:
                await broadcast_to_session(session_id, msg)
        except queue.Empty:
            await asyncio.sleep(0.05)
        except Exception as e:
            print(f"[broadcast] Error: {e}")
            await asyncio.sleep(0.1)


# ---------------------------------------------------------------------------
# App lifecycle
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(app: FastAPI):
    database.init_db(DB_PATH)
    broadcast_task = asyncio.create_task(queue_broadcast_loop())
    print("[main] Web Traffic Analyser backend started")
    yield
    broadcast_task.cancel()
    try:
        await broadcast_task
    except asyncio.CancelledError:
        pass
    proxy_manager.stop()
    print("[main] Backend shut down")


app = FastAPI(title="Web Traffic Analyser", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Session endpoints
# ---------------------------------------------------------------------------

@app.post("/sessions", status_code=201)
async def create_session(payload: SessionCreate):
    session_id = database.save_session(DB_PATH, payload.name, payload.url)
    session = database.get_session(DB_PATH, session_id)
    return session


@app.get("/sessions")
async def list_sessions():
    return database.get_sessions(DB_PATH)


@app.get("/sessions/{session_id}")
async def get_session(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@app.delete("/sessions/{session_id}", status_code=204)
async def delete_session(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    # Stop proxy/browser if active
    if proxy_manager.running:
        proxy_manager.stop()
    proc = browser_processes.pop(session_id, None)
    if proc:
        try:
            proc.terminate()
        except Exception:
            pass
    database.delete_session(DB_PATH, session_id)


@app.post("/sessions/{session_id}/start")
async def start_session(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if proxy_manager.running:
        proxy_manager.stop()

    port = find_free_port(8080)
    proxy_manager.start(session_id=session_id, port=port, db_path=DB_PATH)
    database.update_session_active(DB_PATH, session_id, True)

    proc = await launch_browser(session["url"], port)
    if proc:
        browser_processes[session_id] = proc

    return {
        "status": "started",
        "proxy_port": port,
        "session_id": session_id,
        "ca_cert_info": (
            "To capture HTTPS traffic, trust the mitmproxy CA certificate located at "
            "~/.mitmproxy/mitmproxy-ca-cert.pem. "
            "On macOS: sudo security add-trusted-cert -d -r trustRoot "
            "-k /Library/Keychains/System.keychain ~/.mitmproxy/mitmproxy-ca-cert.pem"
        ),
    }


@app.post("/sessions/{session_id}/stop")
async def stop_session(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    proxy_manager.stop()
    database.update_session_active(DB_PATH, session_id, False)

    proc = browser_processes.pop(session_id, None)
    if proc:
        try:
            proc.terminate()
        except Exception:
            pass

    return {"status": "stopped", "session_id": session_id}


# ---------------------------------------------------------------------------
# Request endpoints
# ---------------------------------------------------------------------------

@app.get("/sessions/{session_id}/requests")
async def get_requests(session_id: int, limit: int = 100, offset: int = 0):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    requests, total = database.get_requests(DB_PATH, session_id, limit=limit, offset=offset)
    return {"items": requests, "total": total, "limit": limit, "offset": offset}


@app.get("/requests/{request_id}")
async def get_request(request_id: int):
    req = database.get_request(DB_PATH, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Request not found")
    # Attach auth tokens so the detail panel can render them without an extra call
    req["auth_tokens"] = database.get_auth_tokens_for_request(DB_PATH, request_id)
    return req


@app.get("/sessions/{session_id}/auth-summary")
async def get_auth_summary(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    tokens = database.get_auth_tokens_for_session(DB_PATH, session_id)
    summary = auth_detector.build_auth_summary(tokens, session["request_count"])
    return summary


# ---------------------------------------------------------------------------
# Analysis endpoint
# ---------------------------------------------------------------------------

@app.get("/sessions/{session_id}/analyze")
async def analyze_session(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    findings = vulnerability.analyze_session(DB_PATH, session_id)
    return findings


# ---------------------------------------------------------------------------
# OpenAPI spec endpoints
# ---------------------------------------------------------------------------

@app.get("/sessions/{session_id}/api-spec")
async def get_api_spec(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    requests, _ = database.get_requests(DB_PATH, session_id, limit=10000, offset=0)
    spec = api_generator.generate_openapi_spec(requests, title=session["name"])
    return spec


@app.get("/sessions/{session_id}/api-spec/yaml")
async def get_api_spec_yaml(session_id: int):
    session = database.get_session(DB_PATH, session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    requests, _ = database.get_requests(DB_PATH, session_id, limit=10000, offset=0)
    spec = api_generator.generate_openapi_spec(requests, title=session["name"])

    yaml_content = yaml.dump(spec, allow_unicode=True, default_flow_style=False, sort_keys=False)
    filename = f"{session['name'].replace(' ', '_').lower()}_openapi.yaml"
    return Response(
        content=yaml_content,
        media_type="application/yaml",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# WebSocket endpoint
# ---------------------------------------------------------------------------

@app.websocket("/ws/{session_id}")
async def websocket_endpoint(websocket: WebSocket, session_id: int):
    await websocket.accept()
    active_connections[session_id].append(websocket)
    print(f"[ws] Client connected to session {session_id}")
    try:
        while True:
            # Keep the connection alive; we only push data from broadcast loop
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception as e:
        print(f"[ws] Connection error: {e}")
    finally:
        try:
            active_connections[session_id].remove(websocket)
        except ValueError:
            pass
        print(f"[ws] Client disconnected from session {session_id}")


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
