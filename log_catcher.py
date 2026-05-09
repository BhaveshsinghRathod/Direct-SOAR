import json
import datetime
import psutil
import ollama
from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import List

app = FastAPI(title="Direct-SOAR API")

# --- CORS & DUMMY ROUTES (Silences 404s) ---
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

@app.get("/favicon.ico", include_in_schema=False)
@app.get("/apple-touch-icon.png", include_in_schema=False)
@app.get("/apple-touch-icon-precomposed.png", include_in_schema=False)
async def ignore_icons():
    return JSONResponse(status_code=200, content={"message": "ignored"})

# --- WEBSOCKET MANAGER ---
class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []
    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)
    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)
    async def broadcast(self, message: str):
        for connection in self.active_connections:
            await connection.send_text(message)

manager = ConnectionManager()

# --- SCHEMAS & PARSERS ---
class RawLogPayload(BaseModel): device_id: str; device_type: str; raw_data: str
class InvestigateRequest(BaseModel): message: str
class ScriptRequest(BaseModel): strategy: str

def parse_windows(raw_data: str): return {"category": "Auth", "severity": "Medium", "details": raw_data}
def parse_kali(raw_data: str): return {"category": "Exploit", "severity": "High", "details": raw_data}
def parse_android(raw_data: str): return {"category": "Honeypot", "severity": "High", "details": raw_data}
def parse_ios(raw_data: str): return {"category": "Mobile", "severity": "Info", "details": raw_data}
PARSER_MAP = {"windows": parse_windows, "kali": parse_kali, "android": parse_android, "ios": parse_ios}

# --- SYSTEM STATS ---
@app.get("/api/system-stats")
async def get_stats():
    return {"cpu": psutil.cpu_percent(), "memory": psutil.virtual_memory().percent}

# --- INGESTION ---
@app.post("/api/ingest")
async def ingest_log(payload: RawLogPayload):
    parsed = PARSER_MAP.get(payload.device_type.lower(), parse_windows)(payload.raw_data)
    log = {
        "timestamp": datetime.datetime.now().isoformat(),
        "device_id": payload.device_id,
        "device_type": payload.device_type,
        "category": parsed["category"],
        "severity": parsed["severity"],
        "message": parsed["details"]
    }
    await manager.broadcast(json.dumps(log))
    return {"status": "success"}

# --- AI TRIAGE ---
@app.post("/api/investigate")
async def investigate_log(request: InvestigateRequest):
    print(f"\n[!] ALERT RECEIVED. Waking AI Agents for: {request.message[:50]}...")
    client = ollama.Client(host='http://127.0.0.1:11434')
    try:
        analyst = client.generate(model='llama3.2:1b', system="You are a strict SOC system. Respond ONLY with exactly 1 short bullet point summarizing the threat.", prompt=f"Alert: {request.message}")
        strategy = client.generate(model='phi3:mini', system="You are a strict automated defense system. Respond ONLY with exactly 2 short, actionable bullet points for containment.", prompt=f"Event: {request.message}")
        print("[*] AI Triage Complete. Awaiting Operator Action.")
        return {"analysis": analyst['response'].strip(), "proposed_strategy": strategy['response'].strip()}
    except Exception as e:
        return {"analysis": "AI Error", "proposed_strategy": str(e)}

# --- CODE GENERATION ---
@app.post("/api/generate-script")
async def generate_script(request: ScriptRequest):
    print(f"[*] Qwen 1.5B Coder Triggered. Generating Script...")
    client = ollama.Client(host='http://127.0.0.1:11434')
    try:
        response = client.generate(model='qwen2.5-coder:1.5b', system="You are an automated code generator. Output ONLY raw Python code to execute the requested actions. No markdown.", prompt=f"Write a Python script to execute these exact steps: {request.strategy}")
        print("[*] Script Generated Successfully.")
        return {"script": response['response'].strip()}
    except Exception as e:
        return {"script": f"# AI Error: {str(e)}"}

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True: await websocket.receive_text()
    except WebSocketDisconnect: 
        manager.disconnect(websocket)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, access_log=False)