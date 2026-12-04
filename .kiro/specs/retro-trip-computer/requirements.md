# Requirements Document

## Introduction

The Retro Trip Computer is a React + Vite + TypeScript single-page application deployable as a static site. It presents a 1990s-era car dashboard aesthetic with LCD/VFD-style displays, segmented bar gauges, and a dot-matrix message line. The app operates in two modes: Demo Mode (default), which replays a bundled sample drive so judges can evaluate it without car hardware, and Live Mode, which connects to an ELM327 OBD-II Bluetooth adapter via the Web Bluetooth API in Chrome to read real vehicle data. Trip computer readouts cover speed, RPM, temperature, engine load, throttle, fuel level, and calculated trip metrics. An Insights panel sends a short trip summary to an LLM and returns plain-language tips on driving style and engine/NVH behaviour. The app must be completable in a two-day hackathon sprint.

## Glossary

- **App**: The Retro Trip Computer single-page application.
- **Dashboard**: The main UI view containing all gauges, readouts, and panels.
- **Demo_Mode**: The default operating mode that replays a bundled sample drive from a JSON file.
- **Live_Mode**: The operating mode that reads real vehicle data via a Bluetooth OBD-II adapter.
- **OBD_Adapter**: An ELM327-compatible Bluetooth OBD-II adapter accessed through the Web Bluetooth API.
- **PID**: An OBD-II Parameter ID, a standardised code used to request a specific sensor value from a vehicle's ECU.
- **Sample_Drive**: A bundled JSON file containing approximately 10 minutes of vehicle telemetry sampled at 2 Hz.
- **Trip**: A single driving session tracked from the start of playback or Bluetooth connection until reset.
- **Trip_Calculator**: The module that derives trip metrics (distance, time, averages) from a stream of telemetry frames.
- **PID_Parser**: The module that decodes raw ELM327 hexadecimal response strings into typed, unit-bearing values.
- **Insights_Panel**: The UI component that displays LLM-generated driving style and NVH tips.
- **LLM**: A large language model API (e.g. OpenAI) used to generate plain-language insights from trip summaries.
- **NVH**: Noise, vibration, and harshness characteristics inferred from RPM and engine load patterns.
- **Frame**: A single telemetry snapshot containing one or more PID values at a given timestamp.
- **Web_Bluetooth**: The browser API used to connect to Bluetooth Low Energy devices from Chrome.

---

## Requirements

### Requirement 1: Demo Mode Playback

**User Story:** As a hackathon judge, I want to try the trip computer without car hardware, so that I can evaluate all features using the bundled sample drive.

#### Acceptance Criteria

1. THE App SHALL default to Demo_Mode on first load without requiring any user action.
2. WHEN Demo_Mode starts, THE App SHALL begin replaying the Sample_Drive at 2 Hz (one Frame every 500 ms), starting from the first Frame.
3. WHILE Demo_Mode is active, THE Dashboard SHALL update all displayed values on each Frame tick.
4. WHEN the Sample_Drive reaches the last Frame, THE App SHALL loop playback back to the first Frame.
5. THE Sample_Drive SHALL contain at minimum 10 minutes of telemetry including speed (PID 010D), RPM (010C), coolant temperature (0105), engine load (0104), throttle position (0111), and fuel level (012F) fields.
6. WHEN the user clicks the Reset Trip button in Demo_Mode, THE Trip_Calculator SHALL reset all accumulated trip metrics to zero and resume accumulation from the current Frame.

---

### Requirement 2: Live OBD-II Connection

**User Story:** As a driver, I want to connect my ELM327 Bluetooth adapter, so that I can see real-time vehicle data on the dashboard.

#### Acceptance Criteria

1. WHEN the user clicks the Connect button, THE App SHALL invoke the Web_Bluetooth API to present a device picker filtered to OBD-II-compatible services.
2. WHEN the user selects a device and the connection succeeds, THE App SHALL transition to Live_Mode and begin polling PIDs at a minimum rate of 1 Hz.
3. THE App SHALL poll the following PIDs in sequence each cycle: 010D (vehicle speed), 010C (RPM), 0105 (coolant temperature), 0104 (engine load), 0111 (throttle position), 012F (fuel level).
4. IF the Web_Bluetooth API is not available in the current browser, THEN THE App SHALL display a message stating that Live Mode requires Chrome with Bluetooth enabled and SHALL remain in Demo_Mode.
5. IF the Bluetooth connection is lost during Live_Mode, THEN THE App SHALL display a connection-lost indicator and SHALL attempt to remain on the Live_Mode screen without crashing.
6. WHEN the user clicks the Disconnect button during Live_Mode, THE App SHALL close the Bluetooth connection and SHALL return to Demo_Mode.

---

### Requirement 3: PID Parsing

**User Story:** As a developer, I want a correct and well-tested PID parser, so that all sensor values displayed on the dashboard are accurate.

#### Acceptance Criteria

1. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 010D, THE PID_Parser SHALL return vehicle speed in km/h as an integer in the range 0–255.
2. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 010C, THE PID_Parser SHALL return engine RPM as a number in the range 0–16383.75, computed as ((A×256)+B)/4.
3. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 0105, THE PID_Parser SHALL return coolant temperature in degrees Celsius as an integer, computed as A−40.
4. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 0104, THE PID_Parser SHALL return engine load as a percentage in the range 0–100, computed as (A×100)/255 rounded to one decimal place.
5. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 0111, THE PID_Parser SHALL return throttle position as a percentage in the range 0–100, computed as (A×100)/255 rounded to one decimal place.
6. WHEN the PID_Parser receives a valid ELM327 hex response string for PID 012F, THE PID_Parser SHALL return fuel level as a percentage in the range 0–100, computed as (A×100)/255 rounded to one decimal place.
7. IF the PID_Parser receives a malformed, empty, or unrecognised response string, THEN THE PID_Parser SHALL return a typed error result rather than throwing an exception.
8. FOR ALL valid hex response strings, encoding a numeric value then parsing the resulting string SHALL return a value equal to the original numeric value within the precision defined by the PID formula (round-trip property).

---

### Requirement 4: Trip Calculations

**User Story:** As a driver, I want accurate trip metrics on the dashboard, so that I can review my journey at a glance.

#### Acceptance Criteria

1. THE Trip_Calculator SHALL maintain trip distance in kilometres, computed by integrating vehicle speed over elapsed time between Frames.
2. THE Trip_Calculator SHALL maintain trip elapsed time in seconds from the first Frame of the current Trip to the most recently processed Frame.
3. WHEN at least one Frame has been processed, THE Trip_Calculator SHALL compute average speed in km/h as trip distance divided by trip elapsed time in hours.
4. WHEN at least one Frame has been processed, THE Trip_Calculator SHALL compute current speed in km/h as the speed value from the most recently processed Frame.
5. THE Trip_Calculator SHALL compute a fuel use estimate in litres per 100 km, using engine load percentage and speed as a proxy, applying the formula: fuel_rate_lph = (load_pct / 100) × 8.0; then accumulating litres; then dividing accumulated litres by trip distance in km × 100.
6. WHEN the user resets the trip, THE Trip_Calculator SHALL set trip distance, elapsed time, accumulated fuel, and all averages to zero before processing the next Frame.
7. FOR ALL sequences of Frames with constant speed S and uniform time intervals T, THE Trip_Calculator SHALL compute trip distance equal to S × (number_of_intervals × T) within a tolerance of 0.1%.

---

### Requirement 5: Retro Dashboard UI

**User Story:** As a hackathon judge, I want the app to look like a 1990s car trip computer, so that the retro aesthetic of the submission is immediately apparent.

#### Acceptance Criteria

1. THE Dashboard SHALL render all numeric readouts using a monospace LCD or VFD-style font (e.g. a seven-segment or dot-matrix typeface) on a dark background.
2. THE Dashboard SHALL display digit colours in either green (#00FF41 or similar) or amber (#FFA500 or similar) throughout, consistent with period-accurate LCD/VFD displays.
3. THE Dashboard SHALL render speed, RPM, coolant temperature, engine load, throttle position, and fuel level each as a segmented bar gauge alongside its numeric value.
4. THE Dashboard SHALL include a dot-matrix message line of at least 20 characters that displays a scrolling or static status message (e.g. current mode, trip reset confirmation).
5. THE Dashboard SHALL display the following trip readouts simultaneously: trip distance (km), trip time (hh:mm:ss), average speed (km/h), current speed (km/h), and fuel use estimate (L/100km).
6. WHEN the display is rendered on a viewport of 1280×720 pixels or larger, THE Dashboard SHALL show all gauges and readouts without horizontal scrolling.

---

### Requirement 6: Insights Panel

**User Story:** As a driver, I want plain-language tips about my driving style and engine behaviour, so that I can understand what the trip data says about my driving and vehicle.

#### Acceptance Criteria

1. WHEN the user clicks the Get Insights button, THE Insights_Panel SHALL assemble a trip summary including average speed, average RPM, average engine load, peak RPM, and total distance, and SHALL send it to the LLM API.
2. WHEN the LLM API returns a response, THE Insights_Panel SHALL display at least two plain-language tips covering driving style (e.g. acceleration smoothness, speed consistency) and at least one tip related to engine sound or NVH patterns (e.g. lugging at low RPM, high-RPM drone).
3. WHILE the LLM API request is in flight, THE Insights_Panel SHALL display a loading indicator and SHALL disable the Get Insights button.
4. IF the LLM API request fails or times out after 15 seconds, THEN THE Insights_Panel SHALL display an error message and SHALL re-enable the Get Insights button.
5. WHERE an LLM API key is not configured, THE Insights_Panel SHALL display a placeholder message instructing the user to add an API key, rather than making a network request.

---

### Requirement 7: Module Structure

**User Story:** As a developer, I want a clean module separation, so that each concern is easy to find, test, and modify independently.

#### Acceptance Criteria

1. THE App SHALL organise OBD-II connection logic and PID parsing exclusively within a module directory named `obd/`.
2. THE App SHALL organise trip metric calculations exclusively within a module directory named `trip/`.
3. THE App SHALL organise all dashboard UI components exclusively within a module directory named `ui/`.
4. THE App SHALL organise insights assembly and LLM API calls exclusively within a module directory named `insights/`.
5. THE App SHALL include unit tests for all PID parsing functions covering each supported PID with at least one valid input and one invalid input.
6. THE App SHALL include property-based tests using fast-check for the PID_Parser round-trip property (Requirement 3, criterion 8) and for the Trip_Calculator distance accumulation property (Requirement 4, criterion 7).
