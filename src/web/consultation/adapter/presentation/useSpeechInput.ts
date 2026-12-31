import { useEffect, useRef, useState } from "react";

type SpeechResult = { isFinal: boolean; 0: { transcript: string } };

type SpeechRecognizer = {
  lang: string;
  continuous: boolean;
  onresult:
    | ((event: {
        resultIndex: number;
        results: ArrayLike<SpeechResult>;
      }) => void)
    | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

type SpeechWindow = {
  SpeechRecognition?: new () => SpeechRecognizer;
  webkitSpeechRecognition?: new () => SpeechRecognizer;
};

const recognizerClass = () => {
  const speechWindow = window as unknown as SpeechWindow;
  return speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
};

export function useSpeechInput(onText: (text: string) => void) {
  const recognizer = useRef<SpeechRecognizer | null>(null);
  const [listening, setListening] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => recognizer.current?.stop(), []);
  const start = () => {
    const Recognizer = recognizerClass();
    if (!Recognizer) return;
    const next = new Recognizer();
    next.lang = "ja-JP";
    next.continuous = true;
    next.onresult = (event) => {
      const spoken = Array.from(event.results)
        .slice(event.resultIndex)
        .filter((result) => result.isFinal)
        .map((result) => result[0].transcript)
        .join("");
      if (spoken) onText(spoken);
    };
    next.onerror = () => setFailed(true);
    next.onend = () => setListening(false);
    recognizer.current = next;
    setFailed(false);
    setListening(true);
    next.start();
  };
  return {
    available: recognizerClass() !== undefined,
    listening,
    failed,
    start,
    stop: () => recognizer.current?.stop(),
  };
}
