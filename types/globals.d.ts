// Globals the game's modules share with the classic script src/boot.js, which runs first.

interface SubstituteBoot {
  blocked: boolean;
  reason: 'file' | 'no-webgl' | 'load-failed' | 'crashed' | null;
  show(card: string): void;
  progress(fraction: number, detail?: string | null): void;
  fail(err?: unknown): void;
  crash(err?: unknown): void;
  ready(): void;
}

// The start-up cards' text in each language (src/boot-strings.js).
declare var SubstituteBootStrings: Record<'en' | 'es' | 'fr', Record<string, string>>;

interface Window {
  SubstituteBoot?: SubstituteBoot;
  // the ?test API (src/testhooks.js)
  __substitute?: Record<string, unknown>;
}

// The desktop application (desktop/preload.cjs): what the page can see of it. Not there on the web.
interface SubstituteDesktop {
  // 'darwin', 'win32', 'linux'
  os: string;
  // whether the application is connected to Steam (it was started with an app id, and Steam is running)
  steam: boolean;
  // what the player is called on Steam (null without Steam): the mentalist chalks it on the board
  steamName: string | null;
  // roughly where the player is, asked of the game's own site by the application (null: not
  // asked, or no answer). src/whereabouts.js
  place(): Promise<{ country: string | null; region: string | null } | null>;
  // (these do nothing without Steam; src/platform.js is what the game calls)
  achieve(id: string): void;
  score(board: string, value: number): void;
  onOverlay(listener: (open: boolean) => void): void;
  // the application's window
  isFullscreen(): boolean;
  toggleFullscreen(): void;
  onFullscreen(listener: (full: boolean) => void): void;
  // the recogniser that runs on the player's machine (src/listen-local.js): its script, and the
  // speech model for each language there is one for, as addresses the page can load
  speech: { script: string; models: Record<string, string> } | null;
}

// Vosk, compiled to WebAssembly (the vosk-browser package): only what the game uses of it.
interface VoskRecogniser {
  on(event: 'result', listener: (message: { result: { text: string } }) => void): void;
  on(event: 'partialresult', listener: (message: { result: { partial: string } }) => void): void;
  acceptWaveformFloat(samples: Float32Array, sampleRate: number): void;
  retrieveFinalResult(): void;
  remove(): void;
}
interface VoskModel {
  KaldiRecognizer: new (sampleRate: number, grammar?: string) => VoskRecogniser;
  setLogLevel(level: number): void;
  terminate(): void;
}

interface Window {
  substituteDesktop?: SubstituteDesktop;
  Vosk?: { createModel(url: string, logLevel?: number): Promise<VoskModel> };
}

// The audio thread's own globals (src/mic-worklet.js runs there, as an AudioWorklet).
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new () => AudioWorkletProcessor): void;
declare var sampleRate: number;
