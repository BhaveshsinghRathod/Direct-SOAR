````md
# Direct-SOAR: Multi-Agent AI Command Center

## Overview
Direct-SOAR is a custom-engineered Security Orchestration, Automation, and Response (SOAR) platform. It is designed to ingest raw security telemetry, visually map attacks to the MITRE ATT&CK framework, and utilize a local, air-gapped multi-agent AI pipeline to autonomously draft and execute defensive mitigation scripts.

This project demonstrates a "Platform-First" architecture, bridging the gap between raw unstructured logs and actionable, C-Suite ready intelligence.

---

## System Architecture

This platform is split into three distinct layers that communicate in real-time:

1. **The Brain (Backend - Python/FastAPI):**  
   A high-speed asynchronous server that listens for incoming JSON logs from various endpoints (Windows, Kali, Android honeypots). It establishes a live WebSocket connection to broadcast these logs instantly.

2. **The Face (Frontend - HTML/JS/CSS):**  
   A dark-mode, SOC-styled dashboard. It catches the WebSocket streams and renders them dynamically. It features an interactive OSINT-style MITRE ATT&CK tree and a "Human-in-the-Loop" approval gateway.

3. **The Intelligence (Local LLMs - Ollama):**
   - **Llama 3.2 (1B):** Acts as the Tier-1 Analyst, identifying the threat vector.
   - **Phi-3 (Mini):** Acts as the Blue Team Strategist, drafting the containment playbook.
   - **Qwen 2.5 Coder (1.5B):** Acts as the Automation Engineer, compiling executable Python/Bash scripts to stop the attack.

---

# 🚀 The Ultimate Execution Guide

This guide contains every single command required to build, launch, and test the SOAR environment from scratch.

---

## Phase 1: Prerequisites & Installation

Before running the code, you must prepare the environment and download the local AI models.

### 1. Clone the Repository

Download the project files to your local machine and navigate into the folder.

```bash
git clone https://github.com/BhaveshsinghRathod/Direct-SOAR.git
cd Direct-SOAR
```

### 2. Install Python Dependencies

This installs FastAPI (the web server backend) and its required components.

```bash
pip install -r requirements.txt
```

### 3. Download the Local AI Models

Instead of sending sensitive telemetry to a cloud API (like OpenAI), this SOAR runs the AI entirely locally on your hardware using Ollama.

Run these commands to download the necessary models:

```bash
ollama pull llama3.2:1b
ollama pull phi3:mini
ollama pull qwen2.5-coder:1.5b
```

---

## Phase 2: Launching the Command Center

To simulate a real enterprise environment, this project requires three separate terminal windows running simultaneously.

### Terminal 1: Wake Up the AI Engine

This starts the local AI server in the background so the SOAR can request playbooks.

```bash
ollama serve
```

### Terminal 2: Start the Backend (The Brain)

Open a second terminal in the project folder.

This command starts the FastAPI server, opens the ingestion port (`8000`), and establishes the live WebSocket connection.

> **Note:** Use `python` instead of `python3` on Windows to ensure it utilizes the correct environment.

```bash
python log_catcher.py
```

### Terminal 3: Start the Frontend (The UI)

Open a third terminal in the project folder.

This command spins up a lightweight web server to host the dashboard interface so your browser can render the HTML/JS securely.

```bash
python -m http.server 8080
```

### View the Dashboard

Open your web browser and go to:

```text
http://localhost:8080
```

Look at the top right corner; if the **LINK** indicator is green, your WebSocket is successfully connected.

---

## Phase 3: Live-Fire Testing (Injecting Attacks)

The dashboard is currently listening.

To see the platform react, you must simulate attacks hitting your network.

Open a **new PowerShell window** and run these commands one by one to inject telemetry into the SOAR.

---

### Attack Simulation 1: Windows SSH Brute Force

**Triggers MITRE T1110 (Brute Force).**

```powershell
Invoke-RestMethod -Uri "http://localhost:8000/api/ingest" `
-Method Post `
-Headers @{"Content-Type"="application/json"} `
-Body '{
  "device_id": "WIN-DC-01",
  "device_type": "windows",
  "raw_data": "EventID: 4625. Account: svc_admin. Source IP: 45.33.22.11. Logon Type: 3. 50 failed attempts detected."
}'
```

---

### Attack Simulation 2: Kali Linux Web Exploit (SQLi)

**Triggers MITRE T1190 (Exploit Public-Facing App).**

```powershell
Invoke-RestMethod -Uri "http://localhost:8000/api/ingest" `
-Method Post `
-Headers @{"Content-Type"="application/json"} `
-Body '{
  "device_id": "KALI-DMZ-DB",
  "device_type": "kali",
  "raw_data": "[CRITICAL] ModSecurity Alert: Blind SQL Injection detected. Payload: UNION SELECT table_name FROM information_schema.tables. Attacker IP: 198.51.100.22. Followed by suspected bash spawn."
}'
```

---

### Attack Simulation 3: Android Honeypot Reconnaissance

**Triggers MITRE T1046 (Network Service Scanning).**

```powershell
Invoke-RestMethod -Uri "http://localhost:8000/api/ingest" `
-Method Post `
-Headers @{"Content-Type"="application/json"} `
-Body '{
  "device_id": "ANDROID-HONEY-01",
  "device_type": "android",
  "raw_data": "Syslog: Unauthorized port scan detected. Nmap SYN Stealth scan originating from IP 185.11.22.33 targeting ADB port 5555."
}'
```

---

## How to Interact with the Alert

1. Click the newly populated log on your dashboard to expand it.
2. Click the `🔍 View Interactive MITRE Map` link in the left panel.
3. Click the `⚡ Consult Phi-3 & Llama for Playbook` button.
4. Review the AI-generated intelligence.
5. Click `Authorize Qwen to Code & Mitigate` to watch the autonomous script compilation.

---

## Phase 4: Multi-Device / SOC Wall Setup (Optional)

If you want to display this dashboard on a separate device (like an iPad or a dedicated monitor) while running the server on your main PC, follow these steps:

### 1. Find Your PC's IP Address

Open PowerShell and type:

```powershell
ipconfig
```

Note your IPv4 Address (example: `10.1.10.68`).

### 2. Update the Frontend

Open:

```text
frontend/app.js
```

Change line 11 from:

```javascript
const SERVER_IP = 'localhost';
```

to your actual IP address:

```javascript
const SERVER_IP = '10.1.10.68';
```

### 3. Restart the Servers

Stop and restart:
- Terminal 2 (Backend)
- Terminal 3 (Frontend)

### 4. Access the Dashboard

On your iPad or second device, open a browser and go to:

```text
http://10.1.10.68:8080
```

---

# ⚠️ Security Notice

This is a laboratory environment built for demonstration.

The Qwen model generates executable Python/Bash code based on simulated threats.

Review all AI-generated scripts in the "Human-in-the-Loop" gateway before approving any execution outside of a strictly controlled sandbox.
````
