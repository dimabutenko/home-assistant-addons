# 01: alert frames inside the video

**Goal.** Motion and sound are visible in the video itself, picture-in-picture included.

**Scope.** Stream `/camera_alert` with a blinking red (motion) and yellow (sound or cry) frame; a test button; 0.2.0.

**Constraints.** `/camera` stays as it is. Re-encode only while watched. No recorded video. No monitor control is
switched.

**Verification.** Go and Python tests; a local run against the monitor, frame pixels checked in memory; on Home
Assistant: the stream plays with sound, the test button shows the frames, CPU load noted.

**Definition of Done.** 0.2.0 installed on Home, the dashboard uses the new stream, results in `HANDOFF.md`.
