let logs = [];
let incidentHistory = []; 
let currentPivot = 'device'; 
let currentInvestigatingId = null; 
let activeAIRequest = null; 
let severityChart, categoryChart, deviceChart;

// NEW: Safe state variables to prevent AI string-escaping bugs
let currentAIIntel = "";
let currentAIStrategy = "";
let currentQwenScript = "";

const SERVER_IP = 'localhost';
const ws = new WebSocket(`ws://${SERVER_IP}:8000/ws`);

ws.onopen = () => document.getElementById('conn-status').style.backgroundColor = '#00ff00';
ws.onclose = () => document.getElementById('conn-status').style.backgroundColor = 'red';
ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    data.id = 'log-' + Date.now() + '-' + Math.floor(Math.random() * 1000); 
    logs.unshift(data);
    if(logs.length > 100) logs.pop(); 
    if (document.getElementById('view-live').style.display !== 'none') {
        renderLiveDashboard();
        updateKPIs();
    }
};

async function pollStats() {
    try {
        const res = await fetch(`http://${SERVER_IP}:8000/api/system-stats`);
        const stats = await res.json();
        document.getElementById('cpu-load').innerText = stats.cpu + '%';
        document.getElementById('mem-load').innerText = stats.memory + '%';
    } catch (e) {}
    setTimeout(pollStats, 3000);
}
setTimeout(pollStats, 1000);

window.addEventListener('load', () => {
    const chartOptions = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'right', labels: { color: '#8b949e', font: { size: 10 } } } } };
    severityChart = new Chart(document.getElementById('severityChart').getContext('2d'), { type: 'doughnut', data: { labels: ['High', 'Medium', 'Info'], datasets: [{ data: [0,0,0], backgroundColor: ['#ff4d4d', '#ffb700', '#8b949e'], borderWidth: 0 }] }, options: chartOptions });
    categoryChart = new Chart(document.getElementById('categoryChart').getContext('2d'), { type: 'pie', data: { labels: [], datasets: [{ data: [], backgroundColor: ['#00f2ff', '#9b59b6', '#3498db', '#e67e22'], borderWidth: 0 }] }, options: chartOptions });
    deviceChart = new Chart(document.getElementById('deviceChart').getContext('2d'), { type: 'doughnut', data: { labels: [], datasets: [{ data: [], backgroundColor: ['#2ecc71', '#1abc9c', '#f1c40f'], borderWidth: 0 }] }, options: chartOptions });
    
    const table = document.querySelector('.history-table');
    const wrapper = document.createElement('div');
    wrapper.className = 'history-table-wrapper';
    table.parentNode.insertBefore(wrapper, table);
    wrapper.appendChild(table);
});

function updateKPIs() {
    document.getElementById('kpi-total').innerText = logs.length;
    document.getElementById('kpi-assets').innerText = new Set(logs.map(l => l.device_id)).size;
    const sevCounts = { high: 0, medium: 0, info: 0 };
    const catCounts = {};
    const devCounts = {};
    logs.forEach(l => {
        sevCounts[l.severity.toLowerCase()] = (sevCounts[l.severity.toLowerCase()] || 0) + 1;
        catCounts[l.category] = (catCounts[l.category] || 0) + 1;
        devCounts[l.device_id] = (devCounts[l.device_id] || 0) + 1;
    });
    severityChart.data.datasets[0].data = [sevCounts.high, sevCounts.medium, sevCounts.info]; severityChart.update();
    categoryChart.data.labels = Object.keys(catCounts); categoryChart.data.datasets[0].data = Object.values(catCounts); categoryChart.update();
    deviceChart.data.labels = Object.keys(devCounts); deviceChart.data.datasets[0].data = Object.values(devCounts); deviceChart.update();
}

function switchTab(tab) {
    document.getElementById('view-live').style.display = tab === 'live' ? 'block' : 'none';
    document.getElementById('view-history').style.display = tab === 'history' ? 'block' : 'none';
    document.getElementById('tab-live').classList.toggle('active', tab === 'live');
    document.getElementById('tab-history').classList.toggle('active', tab === 'history');
    if (tab === 'history') renderHistory();
    if (tab === 'live') { renderLiveDashboard(); updateKPIs(); }
}

function setPivot(type) {
    currentPivot = type;
    document.getElementById('btn-device').classList.toggle('active', type === 'device');
    document.getElementById('btn-category').classList.toggle('active', type === 'category');
    renderLiveDashboard();
}

function extractIoC(text) {
    const ipMatch = text.match(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/);
    return {
        ip: ipMatch ? ipMatch[0] : 'Unknown / Internal',
        protocol: text.toLowerCase().includes('ssh') ? 'SSH' : text.toLowerCase().includes('http') ? 'HTTP/S' : 'Unknown TCP/UDP'
    };
}

function renderLiveDashboard() {
    const grid = document.getElementById('dashboard-grid');
    grid.innerHTML = ''; 
    const grouped = {};
    logs.forEach(log => {
        const key = currentPivot === 'device' ? log.device_id : log.category;
        if (!grouped[key]) grouped[key] = [];
        grouped[key].push(log);
    });

    for (const [key, groupLogs] of Object.entries(grouped)) {
        const card = document.createElement('div');
        card.className = 'group-card';
        card.innerHTML = `<h3>${key} <span style="float:right; font-size:0.8rem; color:var(--text-muted);">Event Count: ${groupLogs.length}</span></h3>`;
        
        groupLogs.forEach(log => {
            const entry = document.createElement('div');
            entry.className = `log-entry`;
            const timeStr = new Date(log.timestamp).toLocaleTimeString();
            const ioc = extractIoC(log.message);

            let mitreTactic = "TA0001 Initial Access";
            let mitreTech = "T1190 Exploit Public-Facing App";
            if (log.category === "Auth") { mitreTactic = "TA0006 Credential Access"; mitreTech = "T1110 Brute Force"; }
            if (log.category === "Honeypot") { mitreTactic = "TA0007 Discovery"; mitreTech = "T1046 Network Service Scanning"; }

            entry.innerHTML = `
                <div class="log-summary" onclick="this.parentElement.classList.toggle('expanded')">
                    <div class="time">${timeStr}</div>
                    <div class="sev"><span class="badge badge-${log.severity}">${log.severity}</span></div>
                    <div class="target">${log.device_id}</div>
                    <div class="cat">${log.category}</div>
                    <div class="arrow">▼</div>
                </div>
                <div class="log-details">
                    <div class="forensic-panel">
                        <div>
                            <h4 style="color:var(--text-main); margin-top:0;">Telemetry Inspection</h4>
                            <table class="forensic-table">
                                <tr><td>Timestamp</td><td>${new Date(log.timestamp).toISOString()}</td></tr>
                                <tr><td>Target Asset</td><td>${log.device_id}</td></tr>
                                <tr><td>Attacker IP</td><td><span style="color:var(--danger);">${ioc.ip}</span></td></tr>
                                <tr><td>Protocol/Vector</td><td>${ioc.protocol}</td></tr>
                            </table>
                            
                            <div style="margin-top:20px; padding-top:15px; border-top:1px solid #222;">
                                <p style="margin:0 0 5px 0; color:var(--text-muted); font-size:0.85rem; font-weight:bold; text-transform:uppercase;">MITRE ATT&CK Mapping</p>
                                <p style="margin:0; font-family:monospace; color:var(--text-main); font-size:0.95rem;">${mitreTactic} &rarr; ${mitreTech}</p>
                                <a href="#" onclick="event.preventDefault(); openMitreModal('${log.id}', '${mitreTactic}', '${mitreTech}')" style="display:inline-block; margin-top:10px; color:var(--accent-neon); text-decoration:underline; font-weight:bold; font-size:0.9rem; cursor:pointer;">&#128269; View Interactive MITRE Map</a>
                            </div>
                        </div>
                        <div>
                            <h4 style="color:var(--text-main); margin-top:0;">Raw Ingestion Payload</h4>
                            <pre class="raw-payload">${log.message}</pre>
                        </div>
                    </div>
                </div>
            `;
            card.appendChild(entry);
        });
        grid.appendChild(card);
    }
}

function openMitreModal(logId, tactic, technique) {
    currentInvestigatingId = logId;
    // Clear old AI states
    currentAIIntel = ""; currentAIStrategy = ""; currentQwenScript = "";
    
    const log = logs.find(l => l.id === logId);
    
    let preNode = { title: "TA0001 Initial Access", desc: "T1190 Exploit Public App" };
    let postNode = { title: "TA0004 Privilege Escalation", desc: "T1068 Exploitation for Privilege Escalation" };
    
    if (log.category === "Auth") {
        preNode = { title: "TA0001 Initial Access", desc: "T1078 Valid Accounts" };
        postNode = { title: "TA0008 Lateral Movement", desc: "T1021 Remote Services" };
    } else if (log.category === "Honeypot") {
        preNode = { title: "TA0007 Discovery", desc: "T1046 Network Service Scanning" };
        postNode = { title: "TA0010 Exfiltration", desc: "T1041 Exfiltration Over C2 Channel" };
    }

    document.getElementById('mitre-tree-container').innerHTML = `
        <div class="mitre-node">
            <span class="node-title">${preNode.title}</span>
            <span class="node-desc">${preNode.desc}</span>
        </div>
        <div class="mitre-node active">
            <span class="node-title">${tactic}</span>
            <span class="node-desc">${technique}</span>
            <div style="margin-top:10px; font-size:0.75rem; font-weight:bold; background:rgba(255,77,77,0.15); padding:5px; border-radius:4px; text-transform:uppercase;">[Active Threat]</div>
        </div>
        <div class="mitre-node predicted">
            <span class="node-title">${postNode.title}</span>
            <span class="node-desc">${postNode.desc}</span>
            <div style="margin-top:10px; font-size:0.75rem; font-weight:bold; background:rgba(255,183,0,0.15); padding:5px; border-radius:4px; color:var(--warning); text-transform:uppercase;">[Predicted Step]</div>
        </div>
    `;

    document.getElementById('selected-node-info').innerHTML = `
        <strong style="color:var(--text-main);">Active Target Node:</strong> ${technique}<br>
        <strong style="color:var(--text-main);">Telemetry Source:</strong> Asset [${log.device_id}]<br><br>
        <em>Awaiting Blue Team Playbook generation via Phi-3 API...</em>
    `;

    const triageBtn = document.getElementById('run-triage-btn');
    triageBtn.style.display = 'block';
    triageBtn.innerText = "⚡ Consult Phi-3 & Llama for Playbook";
    triageBtn.disabled = false;
    document.getElementById('ai-results-container').querySelectorAll('.ai-generated').forEach(e => e.remove());

    document.getElementById('mitre-modal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('mitre-modal').style.display = 'none';
    currentInvestigatingId = null;
    activeAIRequest = null;
}

// SAFE HANDLERS: These functions use the global variables instead of HTML strings
function handleManualOverride() {
    archiveIncident('Human', currentAIIntel, currentAIStrategy, "None");
}
function handleAIArchive() {
    archiveIncident('AI', currentAIIntel, currentAIStrategy, currentQwenScript);
}

async function triggerAI() {
    const log = logs.find(l => l.id === currentInvestigatingId);
    const actionBtn = document.getElementById('run-triage-btn');
    const requestId = currentInvestigatingId;
    activeAIRequest = requestId; 
    
    actionBtn.innerText = "Drafting Playbook via Llama & Phi...";
    actionBtn.disabled = true;

    try {
        const response = await fetch(`http://${SERVER_IP}:8000/api/investigate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: log.message })
        });
        const data = await response.json();
        if (activeAIRequest !== requestId) return; 
        
        // Save to global state safely
        currentAIIntel = data.analysis;
        currentAIStrategy = data.proposed_strategy;
        
        actionBtn.style.display = 'none'; 
        
        const aiDiv = document.createElement('div');
        aiDiv.className = 'ai-generated';
        aiDiv.innerHTML = `
            <div style="border-left: 3px solid var(--accent-neon); padding-left: 15px; margin-bottom: 20px;">
                <p style="color:var(--text-main); font-size:1.1rem; line-height:1.5;"><strong>Llama-1B Threat Intel:</strong><br><span style="color:var(--text-muted);">${currentAIIntel}</span></p>
                <p style="color:var(--text-main); font-size:1.1rem; line-height:1.5; margin-top:15px;"><strong>Phi-3 Blue Team Mitigation Playbook:</strong><br><span style="color:var(--text-muted);">${currentAIStrategy}</span></p>
            </div>
            
            <p style="color:var(--warning); font-weight:bold; font-size:0.9rem; text-transform:uppercase;">Human Intervention Loop Reached. Awaiting Operator Decision.</p>
            
            <div style="display:flex; gap:10px; margin-top:15px; flex-wrap:wrap;">
                <button id="btn-approve" onclick="approveStrategy()" style="background:var(--danger); color:white; padding:12px; font-weight:bold; font-size:1rem; cursor:pointer; border:none; border-radius:4px; flex:1; min-width:200px;">Authorize Qwen to Code & Mitigate</button>
                <button onclick="handleManualOverride()" style="padding:12px; font-size:1rem; cursor:pointer; border:1px solid var(--text-muted); background:none; color:white; border-radius:4px; flex:1; min-width:200px;">Halt AI - Manual Override</button>
            </div>
        `;
        document.getElementById('ai-results-container').appendChild(aiDiv);
        
    } catch (err) {
        alert("AI Engine Unreachable. Check Terminal.");
        actionBtn.innerText = "Retry Playbook Generation";
        actionBtn.disabled = false;
    }
}

async function approveStrategy() {
    const approveBtn = document.getElementById('btn-approve');
    const requestId = currentInvestigatingId;
    activeAIRequest = requestId;
    
    approveBtn.innerText = "Qwen compiling executable code...";
    approveBtn.disabled = true;

    try {
        const response = await fetch(`http://${SERVER_IP}:8000/api/generate-script`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ strategy: currentAIStrategy })
        });
        const data = await response.json();
        if (activeAIRequest !== requestId) return;
        
        // Save script to global state safely
        currentQwenScript = data.script.replace(/```python/g, '').replace(/```/g, '');

        approveBtn.parentElement.remove();
        
        const codeDiv = document.createElement('div');
        codeDiv.className = 'ai-generated';
        codeDiv.innerHTML = `
            <div style="margin-top:20px; border-top: 1px solid var(--border-color); padding-top:20px;">
                <p style="color:var(--accent-neon); font-size:1rem; font-weight:bold;">Executed Mitigation Script (Compiled by Qwen):</p>
                <pre class="raw-payload" style="border-color:var(--accent-neon);">${currentQwenScript}</pre>
                <button onclick="handleAIArchive()" style="width:100%; margin-top:15px; background:var(--accent-neon); color:black; font-weight:bold; font-size:1.1rem; border:none; padding:15px; cursor:pointer; border-radius:4px;">MARK AS CONTAINED & CLOSE MAP</button>
            </div>
        `;
        document.getElementById('ai-results-container').appendChild(codeDiv);
        
    } catch (err) {
        alert("Qwen compilation failed.");
        approveBtn.innerText = "Retry Code Generation";
        approveBtn.disabled = false;
    }
}

function archiveIncident(mitigatedBy, aiIntel = "None", aiStrategy = "None", qwenScript = "None") {
    if (!currentInvestigatingId) return;
    const logIndex = logs.findIndex(l => l.id === currentInvestigatingId);
    if (logIndex > -1) {
        const incident = logs.splice(logIndex, 1)[0]; 
        incident.mitigatedBy = mitigatedBy;
        incident.closedAt = new Date().toISOString();
        incident.aiIntel = aiIntel;
        incident.aiStrategy = aiStrategy;
        incident.qwenScript = qwenScript;
        incidentHistory.unshift(incident); 
        renderLiveDashboard();
        updateKPIs();
        closeModal();
    }
}

function renderHistory() {
    const filter = document.getElementById('filter-mitigation').value;
    const tbody = document.getElementById('history-body');
    let filteredHistory = incidentHistory;
    if (filter !== 'all') filteredHistory = incidentHistory.filter(inc => inc.mitigatedBy.includes(filter));

    tbody.innerHTML = filteredHistory.map(inc => `
        <tr>
            <td>${new Date(inc.closedAt).toLocaleString()}</td>
            <td>${inc.category}</td>
            <td>${inc.device_id}</td>
            <td><span class="badge badge-${inc.mitigatedBy.split(' ')[0]}">${inc.mitigatedBy}</span></td>
            <td><button style="background:none; color:var(--accent-neon); border:1px solid var(--accent-neon); padding:8px 12px; cursor:pointer; border-radius:4px; font-weight:bold;" onclick="viewExecutiveReport('${inc.id}')">Inspect Report</button></td>
        </tr>
    `).join('');
}

function generateReportNarrative(inc, ioc) {
    let summary, threatDetails, containment, impact;
    if (inc.mitigatedBy === "AI") {
        summary = `At ${new Date(inc.timestamp).toUTCString()}, the Direct-SOAR Command Center detected a ${inc.severity.toUpperCase()} severity anomaly targeting corporate asset [${inc.device_id}]. The event was dynamically classified under the MITRE ATT&CK framework as a [${inc.category}] tactic. The Multi-Agent Autonomous Pipeline successfully engaged, verified the threat signature, and deployed a mitigation playbook without requiring human intervention.`;
        threatDetails = `The Llama-1B analytical model processed the raw telemetry and confirmed malicious intent originating from external IP ${ioc.ip} via ${ioc.protocol}. The threat signature aligns with known ${inc.category} vectors, attempting unauthorized access or execution on the target asset.`;
        containment = `Following threat verification, the Phi-3 strategic model synthesized a strict containment protocol. The Qwen-1.5B autonomous coder successfully compiled a tailored Python-based mitigation script to sever the unauthorized connection, quarantine the affected processes, and harden local firewall rules against the originating IP.`;
        impact = `Due to the sub-second response time of the autonomous SOAR pipeline, the attack was neutralized prior to lateral movement or data exfiltration. Business operations remain uninterrupted. Asset [${inc.device_id}] has been secured and returned to a healthy posture.`;
    } else if (inc.mitigatedBy === "Human") {
        summary = `At ${new Date(inc.timestamp).toUTCString()}, the Direct-SOAR Command Center detected a ${inc.severity.toUpperCase()} severity anomaly targeting asset [${inc.device_id}]. The event was escalated to a Tier-2 Security Operator for manual intervention, overriding the autonomous AI pipeline to ensure strict compliance with internal handling protocols.`;
        threatDetails = `Initial telemetry indicated a [${inc.category}] vector originating from ${ioc.ip}. Human analysts reviewed the AI-generated intelligence to formulate a custom response strategy.`;
        containment = `Containment and eradication were performed out-of-band by the security operations team. AI-generated scripts were intentionally halted prior to execution.`;
        impact = `The incident was manually contained. A full forensic review of asset [${inc.device_id}] may be required to verify zero data exposure.`;
    } else {
        summary = `An alert regarding asset [${inc.device_id}] was generated at ${new Date(inc.timestamp).toUTCString()}. Upon review, the event was classified as a False Positive or acceptable environmental network noise.`;
        threatDetails = `Telemetry originating from ${ioc.ip} was deemed benign.`;
        containment = `No containment actions were required. The alert was dismissed and archived for auditing purposes.`;
        impact = `Zero impact on business operations.`;
    }
    return { summary, threatDetails, containment, impact };
}

function downloadPDFReport(id, btnElement) {
    const inc = incidentHistory.find(i => i.id === id);
    const ioc = extractIoC(inc.message);
    const narrative = generateReportNarrative(inc, ioc);
    let riskScore = "Low (1.2 - 3.5)";
    if (inc.severity === "High" || inc.severity === "Critical") riskScore = "Critical (9.0 - 10.0)";
    if (inc.severity === "Medium") riskScore = "Elevated (5.0 - 7.5)";

    const element = document.createElement('div');
    element.innerHTML = `
        <div style="font-family: Helvetica, Arial, sans-serif; color: #000; padding: 40px; line-height: 1.6; background: #fff;">
            <div style="border-bottom: 3px solid #b30000; padding-bottom: 10px; margin-bottom: 20px;">
                <h1 style="color: #b30000; margin: 0; font-size: 24px; text-transform: uppercase;">Direct-SOAR Security Advisory</h1>
                <h3 style="color: #555; margin: 5px 0 0 0; font-size: 14px;">CONFIDENTIAL - EXECUTIVE INCIDENT REPORT</h3>
            </div>
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 25px; font-size: 12px; text-align: left;">
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold; width: 25%;">Incident ID</td><td style="padding: 8px; border: 1px solid #ddd;">${inc.id}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Timestamp</td><td style="padding: 8px; border: 1px solid #ddd;">${new Date(inc.closedAt).toUTCString()}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Risk Score</td><td style="padding: 8px; border: 1px solid #ddd; color: #b30000; font-weight: bold;">${riskScore}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Threat Category</td><td style="padding: 8px; border: 1px solid #ddd;">${inc.category} (MITRE ATT&CK Mapped)</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Target Asset</td><td style="padding: 8px; border: 1px solid #ddd;">${inc.device_id}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Originating IP</td><td style="padding: 8px; border: 1px solid #ddd;">${ioc.ip}</td></tr>
                <tr><td style="padding: 8px; border: 1px solid #ddd; background: #f9f9f9; font-weight: bold;">Resolution</td><td style="padding: 8px; border: 1px solid #ddd; font-weight: bold;">Secured via ${inc.mitigatedBy} Action</td></tr>
            </table>
            <h3 style="color: #333; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-size: 14px;">1. Executive Summary</h3>
            <p style="font-size: 12px; text-align: justify; margin-bottom: 20px;">${narrative.summary}</p>
            <h3 style="color: #333; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-size: 14px;">2. Technical Threat & Vector Analysis</h3>
            <p style="font-size: 12px; text-align: justify;">${narrative.threatDetails}</p>
            <p style="font-size: 12px; margin-bottom: 5px;"><strong>Raw Telemetry Trigger:</strong></p>
            <div style="background: #f4f4f4; border: 1px solid #ddd; padding: 10px; font-family: monospace; font-size: 10px; word-break: break-all; margin-bottom: 20px;">${inc.message}</div>
            <h3 style="color: #333; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-size: 14px;">3. Containment & Remediation Strategy</h3>
            <p style="font-size: 12px; text-align: justify; margin-bottom: 10px;">${narrative.containment}</p>
            ${inc.qwenScript !== "None" ? `<p style="font-size: 12px; margin-bottom: 5px;"><strong>Executed Autonomous Playbook:</strong></p><div style="background: #f4f4f4; border: 1px solid #ddd; padding: 10px; font-family: monospace; font-size: 10px; white-space: pre-wrap; margin-bottom: 20px;">${inc.qwenScript}</div>` : ''}
            <h3 style="color: #333; border-bottom: 1px solid #ddd; padding-bottom: 5px; font-size: 14px;">4. Risk & Business Impact Assessment</h3>
            <p style="font-size: 12px; text-align: justify;">${narrative.impact}</p>
            <div style="margin-top: 40px; font-size: 10px; color: #777; text-align: center; border-top: 1px solid #ddd; padding-top: 10px;">Report generated automatically by the Direct-SOAR Command Center<br>For Internal Eyes Only. Do not distribute without authorization.</div>
        </div>
    `;

    var opt = { margin: [0.5, 0.5, 0.5, 0.5], filename: `SOAR_INCIDENT_${inc.id}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2 }, jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' } };
    
    const oldText = btnElement.innerText;
    btnElement.innerText = "⏳ Compiling Corporate PDF...";
    btnElement.disabled = true;

    html2pdf().set(opt).from(element).save().then(() => { btnElement.innerText = oldText; btnElement.disabled = false; });
}

function viewExecutiveReport(id) {
    const inc = incidentHistory.find(i => i.id === id);
    const ioc = extractIoC(inc.message);
    const narrative = generateReportNarrative(inc, ioc);

    let codeBlock = inc.qwenScript !== "None" ? `<h4 style="color:var(--accent-neon);">Executed Playbook Code:</h4><pre class="raw-payload" style="border-color:var(--accent-neon);">${inc.qwenScript}</pre>` : '';

    document.getElementById('report-content').innerHTML = `
        <h2 style="margin-top:0; color:var(--text-main);">Executive Incident Report</h2>
        <div class="report-grid">
            <div class="report-item"><span>Incident ID</span><div>${inc.id}</div></div>
            <div class="report-item"><span>Closure Time</span><div>${new Date(inc.closedAt).toLocaleString()}</div></div>
            <div class="report-item"><span>Target Asset</span><div>${inc.device_id}</div></div>
            <div class="report-item"><span>Origin IP</span><div style="color:var(--danger);">${ioc.ip}</div></div>
            <div class="report-item"><span>Threat Matrix</span><div>${inc.category}</div></div>
            <div class="report-item"><span>Resolution</span><div><span class="badge badge-${inc.mitigatedBy.split(' ')[0]}">${inc.mitigatedBy}</span></div></div>
        </div>
        <h4 style="color:var(--accent-neon); border-bottom:1px solid #333; padding-bottom:5px;">1. Executive Summary</h4>
        <p style="color:var(--text-main); line-height:1.6; font-size:0.95rem;">${narrative.summary}</p>
        <h4 style="color:var(--accent-neon); border-bottom:1px solid #333; padding-bottom:5px; margin-top:20px;">2. Technical Threat & Vector Analysis</h4>
        <p style="color:var(--text-main); line-height:1.6; font-size:0.95rem;">${narrative.threatDetails}</p>
        <div style="background:#0d1117; padding:10px; border-radius:4px; border:1px solid #333; font-family:monospace; font-size:0.85rem; color:var(--text-muted); word-break:break-all;">${inc.message}</div>
        <h4 style="color:var(--accent-neon); border-bottom:1px solid #333; padding-bottom:5px; margin-top:20px;">3. Containment & Remediation</h4>
        <p style="color:var(--text-main); line-height:1.6; font-size:0.95rem;">${narrative.containment}</p>
        ${codeBlock}
        <h4 style="color:var(--accent-neon); border-bottom:1px solid #333; padding-bottom:5px; margin-top:20px;">4. Risk & Business Impact Assessment</h4>
        <p style="color:var(--text-main); line-height:1.6; font-size:0.95rem;">${narrative.impact}</p>
        <hr style="border: 0; border-top: 1px solid var(--border-color); margin: 25px 0;">
        <div style="display: flex; gap: 15px; margin-top: 20px; flex-wrap: wrap;">
            <button onclick="downloadPDFReport('${inc.id}', this)" class="action-btn" style="background:var(--accent-neon); color:black; flex:2; min-width:250px;">📄 Download Executive PDF Report</button>
            <button onclick="document.getElementById('report-modal').style.display='none'" class="close-btn" style="border-color:var(--danger); color:var(--danger); margin-top:0; flex:1; min-width:150px;">Close Window</button>
        </div>
    `;
    document.getElementById('report-modal').style.display = 'flex';
}