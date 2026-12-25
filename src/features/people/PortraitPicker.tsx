import { useEffect, useRef } from "react";

import { fileUrl, type PersonCluster } from "../../ipc";
import { chosenPortrait, usePortraits, withPortrait } from "./portraits";

export function PortraitPicker({ person, dismiss }: { person: PersonCluster; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const chosen = usePortraits((s) => chosenPortrait(person, s.choices));
  const select = (crop: string | null) => {
    usePortraits.setState(({ choices }) => ({ choices: withPortrait(choices, person, crop) }));
    dismiss();
  };

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className="portrait-picker"
      aria-label="Choose portrait"
      onCancel={dismiss}
      onKeyDown={(event) => event.stopPropagation()}
      onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}
    >
      <header>
        <strong>Choose portrait</strong>
        <button onClick={() => select(null)} aria-pressed={chosen === null}>Automatic</button>
        <button onClick={dismiss} aria-label="Close">×</button>
      </header>
      <div>
        {person.chips.map((crop, index) => (
          <button
            key={crop}
            aria-label={`Portrait ${index + 1}`}
            aria-pressed={crop === (chosen ?? person.cover)}
            onClick={() => select(crop)}
          >
            <img src={fileUrl(crop)} alt="" loading="lazy" draggable={false} />
          </button>
        ))}
      </div>
    </dialog>
  );
}
