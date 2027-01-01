"""Stands in for Ollama in the tests: the same two addresses, the same shape of answers."""
import json
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import helper


class H(BaseHTTPRequestHandler):
    seen, think_ok = [], True

    def log_message(self, *a):
        pass

    def out(self, code, x):
        d = json.dumps(x).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(d)))
        self.end_headers()
        self.wfile.write(d)

    def do_GET(self):
        self.out(200, {"models": [{"name": "nomic-embed-text:latest", "size": 3e8}, {"name": "gpt-oss:120b-cloud", "size": 400, "remote_host": "https://ollama.com"}, {"name": "qwen3:4b", "size": 2.6e9}, {"name": "llama3.2:1b", "size": 1.3e9}, {"name": "qwen3:235b", "size": 1.4e11}]})

    def do_POST(self):
        b = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        type(self).seen.append(b)
        if "think" in b and not self.think_ok:
            return self.out(400, {"error": "this model does not support thinking"})
        s, u = (m["content"] for m in b["messages"])
        self.out(200, {"message": {"role": "assistant", "content": "<think>Let me see {</think>" + json.dumps(helper.honest(s, u, b["format"]))}})


def serve(port=0):
    return ThreadingHTTPServer(("127.0.0.1", port), H)


if __name__ == "__main__":
    import sys
    serve(int(sys.argv[1])).serve_forever()
_ = re
