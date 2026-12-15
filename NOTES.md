# Working notes (demo refactor)
Findings and IDs (R1, H1, V1, S1...) are in REFACTOR_PLAN.md. Branch: demo-refactor. `main` = original code.
Test server: PORT=3100 python server.py (port 3000 belongs to the user, never stop it).

## Contracts between modules (do not change without telling the orchestrator)
- TslVisionEngine(video, canvas): async initialize(), async startCamera(), stopCamera(), simulateSignDetection(signId), onSignDetected(cb), onFrameStats(cb), onError(cb), onLandmarks(cb)
  - sign event: { sign, simulated:boolean, engine:'rules'|'model'|'simulated', candidates:[{signId, score}] }  (no invented confidence)
  - frame stats: { state:'no_hand'|'neutral'|'holding'|'waiting_release', signId|null, holdProgress:0..1, numHands, bodyTracked:boolean }
  - landmarks event (every processed frame): { t, hands:[{side:'Left'|'Right', image:[21 {x,y,z}], world:[21 {x,y,z}]}], pose:[33 {x,y,z,visibility}]|null, poseWorld:[33]|null }
- js/services/signPlanner.js: planSigns(text) -> { signs:string[], missing:boolean, negated:boolean }   (pure, Node-testable)
- js/services/triageRules.js: triage(signIds) -> { level:'RED'|'AMBER'|'GREEN', reasonTa, reasonEn }   (pure, no diagnosis, no drug advice)
- js/services/drugSafety.js: checkPrescription(names) -> { status:'conflict'|'clear'|'not_checked', conflicts:[{a,b,effectEn,effectTa}], unknown:string[] }   (pure)
- SpeechAudioService: existing public methods stay; lastSpeech = { engine:string, ms:number, cached:boolean }|null; onSpeechInfo(cb)
- POST /api/tts/synthesize {text,lang,speaker} -> 200 {success,audio_base64,engine,latency_ms,cached}; 503 {success:false} when no real voice is available (never a beep)
