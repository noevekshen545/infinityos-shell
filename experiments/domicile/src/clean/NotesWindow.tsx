import { useRef, useState } from "react";

const STORAGE_KEY = "infinityos.clean.notes.v2";

const readStoredNotes = (): string => {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
};

export const NotesWindow = () => {
  const [text, setText] = useState(readStoredNotes);
  const [status, setStatus] = useState(() => {
    const initial = readStoredNotes();
    return initial === "" ? "Ready" : `${initial.length} characters`;
  });
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  const persist = (value: string): void => {
    try {
      globalThis.localStorage?.setItem(STORAGE_KEY, value);
      setStatus(`${value.length} characters · saved`);
    } catch {
      setStatus(`${value.length} characters`);
    }
  };

  const handleInput = (value: string): void => {
    if (value === text) return;
    setText(value);
    persist(value);
  };

  const clear = (): void => {
    setText("");
    persist("");
    const area = areaRef.current;
    if (area !== null) {
      try {
        area.focus({ preventScroll: true });
      } catch {
        area.focus();
      }
    }
  };

  return (
    <div className="clean-notes">
      <div className="clean-notes-toolbar">
        <button className="clean-btn" type="button" onClick={clear}>
          New
        </button>
        <button className="clean-btn" type="button" onClick={clear}>
          Clear
        </button>
        <span className="clean-notes-status">{status}</span>
      </div>
      <textarea
        ref={areaRef}
        className="clean-notes-area"
        placeholder="Write something to test the I-beam cursor and selection…"
        spellCheck={false}
        data-clean-autofocus="true"
        value={text}
        onChange={(event) => handleInput(event.currentTarget.value)}
        onInput={(event) => handleInput(event.currentTarget.value)}
      />
    </div>
  );
};
