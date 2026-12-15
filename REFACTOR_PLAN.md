# Maruthuva TSL: Audit and Refactor Plan

Audited 15 Dec 2026 by reading the code and testing the app running on `localhost:3000`.

**Verdict:** the idea and the two-way flow are strong. The demo is not reliable yet, and several on-screen claims would not survive a judge's question. Fix trust and reliability first, then the model and the hand, then polish.

**Demo goal:** one uninterrupted two-minute conversation. The patient signs, the doctor hears Tamil, the doctor speaks, and the patient sees a clear signed reply.

## 1. What is broken

P0 = breaks the demo or is unsafe. P1 = clearly hurts it. P2 = cleanup.

### Recognition

| # | P | Finding | Evidence |
|---|---|---|---|
| R1 | P0 | **Body tracking crashes.** The old MediaPipe Hands and Pose libraries collide when loaded together, and the error is swallowed. The HEAD/CHEST/STOMACH circles in your screenshot sit at the hard-coded default positions, which is why CHEST is on your mouth. | Started together in a test, both aborted; Pose was requesting Hands' files. `tslVisionEngine.js:266-275` |
| R2 | P0 | **Nearly any hand position is a symptom.** There is no real "not signing" state. | One-hand sweep over the frame, 5 hand shapes: 89% of 2,000 positions gave a medical sign |
| R3 | P0 | **A single frame triggers it.** The 6-frame vote also passes with 1 frame in the buffer. | Fired on frame 1 |
| R4 | P0 | **A held sign keeps re-firing**, restarting the speech and adding log entries each time. | 5 triggers in 6 seconds |
| R5 | P0 | **There is no trained model.** "Random Forest (99% Trained)" is five hand-written `if` functions. The repo has no dataset, training script or accuracy report. | `rfGestureClassifier.js:25-92` |
| R6 | P0 | **Confidence is made up.** 94-98% are constants, and "100% LOCK" is fixed text. | `tslVisionEngine.js:874`, `app.js:937` |
| R7 | P1 | Only the index fingertip of one hand is used, with no movement. TSL signs depend on movement. | `tslVisionEngine.js`, landmark 8 |
| R8 | P1 | The recorder covers 5 signs and saves one fingertip plus body points, not the 21 hand joints. | `rfGestureClassifier.js`, `sampleFrame` |
| R9 | P1 | Labels drawn on the video appear mirrored. | Visible in your screenshot |

### Signing hand (doctor to patient)

| # | P | Finding | Evidence |
|---|---|---|---|
| H1 | P0 | **Unknown questions show the wrong sign.** "Do you have diabetes?", "Are you allergic to penicillin?" and "Do you smoke?" all show *where is the pain*. "Please sit down" shows *take a tablet*. | Ran each phrase through the planner |
| H2 | P0 | **Negation is lost and short words mis-match.** "You do **not** have a fever" signs *fever*. "Heart" and "year" both trigger *eye/ear pain*, because they contain "ear". | `qwenClinicalService.js:316` |
| H3 | P1 | **It is a flat drawing, not 3D,** and it floats with no body. Chest pain and stomach pain differ mainly by location, which the viewer cannot see. | `tslAvatarRenderer.js` uses a 2D canvas |
| H4 | P1 | **The picture is squashed vertically by about 22%,** and it ignores high-DPI screens. | Canvas 643x413 shown at 640x320 |
| H5 | P1 | Every sign is only 2 poses lasting about 1 second. Title and controls overlap. | All 26 signs measured |
| H6 | P1 | `diabetes`, `blood_pressure`, `severe_pain` play a generic wave. `how_many_days`, `bleeding`, `show_prescription` have animations but no dictionary entry, so they are silently skipped. | Compared dictionary and animations |
| H7 | P1 | The patient's own sign replaces the doctor's message on the doctor's screen. | `app.js:975` |

### Voice

| # | P | Finding | Evidence |
|---|---|---|---|
| V1 | P0 | **Failed speech plays a beep** and reports success, so the browser voice fallback never runs. | `tts_orchestrator.py:608-612` |
| V2 | P0 | **The "AI4Bharat IndicF5" voice is actually Google Translate's** unofficial endpoint. No Sarvam key was visible to my shell, and every uncached request was served this way. | `tts_orchestrator.py:543,764` |
| V3 | P1 | **The voice picker does nothing.** Kavya and Vijay returned byte-identical audio, and the Sarvam path hard-codes Kavya. | Live test, `tts_orchestrator.py:427` |
| V4 | P1 | **The "under 500ms" claim is false without a cache hit.** Measured 799-1,097ms uncached, 6ms cached. The on-screen "120ms" and "0.8ms" are constants. | `sarvamAiService.js:80`, `app.js:586` |
| V5 | P1 | The mic listens in Tamil unless audio is set to English only, so an English-speaking doctor is misheard in the default mode. | `app.js:1146` |
| V6 | P1 | The Sarvam speech-to-text function is not connected to the mic, and names an old model (`saaras:v1`). | `sarvamAiService.js:301` |

### Clinical safety and honesty

| # | P | Finding | Evidence |
|---|---|---|---|
| S1 | P0 | **The drug check approves dangerous pairs.** Aspirin + Ibuprofen and Sildenafil + Nitroglycerin both return "safe". Rules only match exact text, and unknown drugs pass. | Ran `validatePrescription` |
| S2 | P0 | **Invented patient vitals** (SpO2 98%, BP 120/80) are shown as real. | `app.js:1340` |
| S3 | P0 | **"Air-Gapped Local PHI" is false.** Text goes to Google and MyMemory, with certificate checks disabled for MyMemory. | `api/translate.py:67-68` |
| S4 | P0 | "Qwen2.5" triage is `if` rules unless an endpoint is configured. One gesture can produce "Myocardial Infarction" and drug advice. | `qwenClinicalService.js:380-440` |
| S5 | P1 | Typed and translated text is inserted into the log as raw HTML. | `app.js:1378` |
| S6 | P1 | The notes on how TSL differs from ISL have no source. They need review by a Deaf TSL signer. | `tslMedicalVocabulary.js` |

### Screens

- 124 controls on one page, 2,393px tall at 1440x900. On a phone it is 5,610px, and the camera starts 1,117px down.
- Header, demo ribbon and SOS bar use about 45% of the first desktop screen before either main panel starts.
- Symptoms can be entered in 4 places: SOS bar, simulation grid, body map, presets. Audio can be muted or switched in 3.
- The recorder toolbar sits on top of the "show your hands" guide.

## 2. Phase 1: Make it trustworthy and reliable

**About 15 minutes of my time. Nothing needed from you.**

1. **Tracking:** replace both old libraries with `@mediapipe/tasks-vision`, which provides hand and pose tracking in one runtime. Store library and models (about 14 MB of models) in the repo so venue Wi-Fi cannot break recognition. *(R1)*
2. **Triggering:** require a held sign, add a real neutral state, fire once, and re-arm when the hand drops. Show "Did you mean chest pain? Yes / No" before speaking. *(R2, R3, R4)*
3. **Honest labels:** remove made-up confidence, latency, vitals, "99% trained" and "air-gapped". Name the engine that actually ran. *(R5, R6, V2, V4, S2-S4)*
4. **Doctor replies:** match whole words, handle "not", and when a sign is missing show large Tamil text marked "no sign available". Never substitute another sign. *(H1, H2, H6)*
5. **Voice:** remove the beep so the browser voice takes over, pre-record demo phrases, pass the chosen voice through, add a Tamil/English mic switch. *(V1, V3, V5)*
6. **Safety:** match drugs by ingredient, return "not checked" for unknowns, escape log text, restore certificate checks. *(S1, S3, S5)*

**Screen cleanup, same phase:**

| Keep on the main screen | Move | Remove |
|---|---|---|
| Camera and detected sign | Lexicon, voice and speed to one Settings menu | Judge ribbon and trust badges |
| Signing figure and Tamil subtitle | Recorder and telemetry to `?dev=1` | Fake vitals card |
| Doctor text box, mic, 4 quick questions | Body map and pain scale to one "Point to pain" tab | Applause popup, waveform |
| Conversation log | Simulation grid to `?dev=1` as backup | Duplicate mute and language buttons |
| One SOS button | Rule vault to `?dev=1` | "SQL" and "Qwen" wording |

**Done when:**
- [ ] Body markers follow a moving person on the real webcam
- [ ] 60 seconds of ordinary movement causes no spoken symptoms
- [ ] A sign held for 6 seconds triggers exactly once
- [ ] The phrases listed in H1 and H2 never show a wrong sign
- [ ] Both dangerous drug pairs are flagged
- [ ] The main flow fits one 1440x900 screen without scrolling

## 3. Phase 2: Real dataset, real model, real 3D signer

**About 25 minutes of my time, plus 45-60 minutes of recording by your team.**

One set of recordings does both jobs: it trains the recogniser *and* drives the 3D figure. The figure then replays real human movement instead of hand-typed angles.

1. **Recorder** (`?dev=1`): 2-second clips, both hands (21 3D joints each) plus upper body, with signer ID. Landmarks only, no video saved.
2. **Dataset, 8 signs plus neutral:** chest pain, breathlessness, fever, headache, stomach pain, vomiting, dizziness, emergency. Target 5 people x 15 clips x 9 classes = **675 clips**. Neutral must include scratching, adjusting hair and resting hands.
3. **Training** (`train/train.py`, scikit-learn): positions scaled to shoulder width plus movement over time. Export to JSON and run in the browser.
4. **Honest score:** test on a person the model never saw. Publish per-sign results and a confusion matrix. Expect less than 99%; a real number is a stronger answer.
5. **3D signer** (Three.js): head, shoulders and torso with two solid hands. Skin tone against a plain dark background, contact point highlighted, movement trail, front/side view, slow replay, step captions.
6. **Dataviz:** one confidence bar with the top 3 candidates, and a confusion matrix in dev mode. Nothing decorative.

**Public data:** [INCLUDE](https://huggingface.co/datasets/ai4bharat/INCLUDE) has 263 Indian Sign Language words filmed in Chennai, but is about 57 GB and I could not confirm it has medical signs. A [smaller emergency set](https://data.mendeley.com/datasets/2vfdm42337/1) covers 8 ISL words including *pain*, *help* and *doctor*. I found no public TSL medical dataset in a brief search. **Your own recordings are therefore the project's strongest differentiator.** ISL clips must not be labelled TSL.

**Done when:**
- [ ] Macro-F1 on an unseen person is reported; target 0.85 or higher
- [ ] Neutral false triggers are at or below 2%
- [ ] 3 people unfamiliar with the app correctly tell chest, stomach and head signs apart on the figure
- [ ] At least one fluent TSL signer has reviewed all 8 signs

If the score misses the target, cut to the 5 strongest signs instead of hiding it.

## 4. Phase 3: Voice quality and demo lock

**About 15 minutes of my time, plus your rehearsal. Needs a Sarvam API key on the server for items 1 and 2.**

1. **Speech-to-text:** send mic audio through our server to Sarvam, with browser recognition as fallback. Sarvam's pages disagree on the newest version (`saaras:v3` or `v4`), so confirm when integrating. The key never reaches the browser. *(V6)*
2. **Text-to-speech:** Sarvam voice with working selection, then saved audio, then browser voice. Show the measured time.
3. **Doctor confirmation:** show the recognised sentence and planned signs before sending.
4. **Offline rehearsal:** run the scripted demo with Wi-Fi off. Simulation stays as a labelled backup.
5. **Delete leftovers:** duplicated server code, unused components, outdated README claims.

**Done when:**
- [ ] 20 recorded doctor phrases (10 Tamil, 10 English) are scored for accuracy
- [ ] The demo runs 5 times in a row with no reload
- [ ] The scripted path works offline
- [ ] Every number on screen or in the README can be reproduced

## 5. Two-minute demo

1. **0:00** The patient scratches their head. Nothing triggers.
2. **0:15** The patient signs *chest pain* and confirms. Tamil speech plays and the case is marked urgent.
3. **0:40** The doctor asks in Tamil, "How many days?" The 3D figure signs it.
4. **1:10** The doctor adds Aspirin and Ibuprofen. The app blocks the pair.
5. **1:30** Show the confusion matrix: "tested on a person the model never saw".

## 6. Cut on purpose

React rewrite, all 26 signs, full-sentence TSL grammar, a larger language model, AI diagnosis, user accounts. None of them improves the two-minute demo.
