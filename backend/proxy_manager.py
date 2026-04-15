import asyncio
import threading
import queue
import json
import time
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timezone

from mitmproxy import options, http
from mitmproxy.tools import dump as mitm_dump

# Global queue for passing captured flows to FastAPI
flow_queue: queue.Queue = queue.Queue()


class CaptureAddon:
    """mitmproxy addon that captures all HTTP/S flows."""

    def __init__(self, session_id: int, db_path: str):
        self.session_id = session_id
        self.db_path = db_path

    def response(self, flow: http.HTTPFlow) -> None:
        if flow.response is None:
            return

        try:
            parsed = urlparse(flow.request.pretty_url)

            # Calculate response time
            if flow.response.timestamp_start and flow.request.timestamp_start:
                response_time = (
                    flow.response.timestamp_start - flow.request.timestamp_start
                ) * 1000
            else:
                response_time = 0

            # Decode request body safely
            req_body = None
            if flow.request.content:
                try:
                    req_body = flow.request.content.decode("utf-8", errors="replace")
                except Exception:
                    req_body = repr(flow.request.content[:500])

            # Decode response body safely
            resp_body = None
            if flow.response.content:
                try:
                    resp_body = flow.response.content.decode("utf-8", errors="replace")
                    if len(resp_body) > 50000:
                        resp_body = resp_body[:50000] + "\n... [truncated]"
                except Exception:
                    resp_body = repr(flow.response.content[:500])

            content_type = (
                flow.response.headers.get("content-type", "").split(";")[0].strip()
            )

            flow_data = {
                "session_id": self.session_id,
                "timestamp": datetime.now(timezone.utc).isoformat(),
                "method": flow.request.method,
                "url": flow.request.pretty_url,
                "host": parsed.netloc or flow.request.host,
                "path": parsed.path or "/",
                "query_params": json.dumps(dict(parse_qs(parsed.query))),
                "request_headers": json.dumps(dict(flow.request.headers)),
                "request_body": req_body,
                "response_status": flow.response.status_code,
                "response_headers": json.dumps(dict(flow.response.headers)),
                "response_body": resp_body,
                "response_time_ms": response_time,
                "content_type": content_type or None,
            }

            # Save to DB — SQLite WAL mode supports concurrent writes
            from database import save_request, save_auth_tokens  # local import to avoid circular deps
            from auth_detector import detect_auth

            request_id = save_request(self.db_path, flow_data)
            flow_data["id"] = request_id

            # Deserialise JSON strings for the queue payload
            flow_data["query_params"] = json.loads(flow_data["query_params"])
            flow_data["request_headers"] = json.loads(flow_data["request_headers"])
            flow_data["response_headers"] = json.loads(flow_data["response_headers"])

            # Detect and persist any auth tokens in this request
            auth_findings = detect_auth(flow_data)
            if auth_findings:
                save_auth_tokens(self.db_path, auth_findings)
                flow_data["has_auth"] = True
            else:
                flow_data["has_auth"] = False

            flow_queue.put({"type": "request", "data": flow_data})

        except Exception as e:
            print(f"[CaptureAddon] Error capturing flow: {e}")


class ProxyManager:
    def __init__(self) -> None:
        self._master = None
        self._thread: threading.Thread | None = None
        self._port: int = 8080
        self._running: bool = False

    def start(
        self, session_id: int, port: int = 8080, db_path: str = "traffic.db"
    ) -> None:
        if self._running:
            self.stop()

        self._port = port

        def run_proxy() -> None:
            loop = asyncio.new_event_loop()
            asyncio.set_event_loop(loop)

            # DumpMaster calls asyncio.get_running_loop() in __init__, so it
            # must be constructed while the loop is already running — hence the
            # async wrapper.
            async def _start_and_run() -> None:
                opts = options.Options(
                    listen_host="127.0.0.1",
                    listen_port=port,
                    ssl_insecure=True,
                )
                self._master = mitm_dump.DumpMaster(opts)
                self._master.addons.add(CaptureAddon(session_id, db_path))
                await self._master.run()

            try:
                loop.run_until_complete(_start_and_run())
            except Exception as e:
                print(f"[ProxyManager] Proxy stopped: {e}")
            finally:
                loop.close()

        self._thread = threading.Thread(
            target=run_proxy, daemon=True, name="mitmproxy"
        )
        self._thread.start()
        self._running = True

        # Give the proxy a moment to bind its port
        time.sleep(1.5)
        print(f"[ProxyManager] Proxy started on port {port}")

    def stop(self) -> None:
        if self._master:
            try:
                self._master.shutdown()
            except Exception as e:
                print(f"[ProxyManager] Error during shutdown: {e}")
        self._running = False
        self._master = None
        print("[ProxyManager] Proxy stopped")

    @property
    def port(self) -> int:
        return self._port

    @property
    def running(self) -> bool:
        return self._running
