import { IconSettings, IconX } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";

import { parseNumber, Slider } from "../../components/shell/Slider";
import { fileUrl, type PersonCluster } from "../../ipc";
import { automaticPortrait, chosenPortrait, usePortraits, withPortrait } from "./portraits";

export function PortraitPicker({ person, dismiss }: { person: PersonCluster; dismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [settings, setSettings] = useState(false);
  const { choices, sizeWeight } = usePortraits();
  const chosen = chosenPortrait(person, choices);
  const automatic = automaticPortrait(person.chips, sizeWeight);
  const select = (crop: string | null) => {
    usePortraits.setState(({ choices }) => ({ choices: withPortrait(choices, person, crop) }));
    dismiss();
  };

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    node?.focus();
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
        <button
          className={chosen === null ? "develop-toggle on" : "develop-toggle"}
          onClick={() => select(null)}
          aria-pressed={chosen === null}
          title="Use the automatically selected portrait"
        >
          Auto
        </button>
        <button
          className="portrait-action"
          title="Automatic portrait settings"
          aria-label="Automatic portrait settings"
          aria-expanded={settings}
          onClick={() => setSettings(!settings)}
        >
          <IconSettings size={16} />
        </button>
        <button className="portrait-action" onClick={dismiss} aria-label="Close"><IconX size={16} /></button>
      </header>
      {settings && (
        <section className="portrait-settings">
          <img src={fileUrl(automatic)} alt="Automatic portrait preview" draggable={false} />
          <Slider
            label={`Likeness ${100 - sizeWeight}%`}
            accessibleLabel="Face size weight"
            value={sizeWeight}
            neutral={0}
            min={0}
            max={100}
            step={1}
            display={`Face size ${sizeWeight}%`}
            parse={parseNumber}
            ticks={[]}
            layout="stacked"
            title="Favor a typical likeness on the left or a larger face on the right."
            onChange={(sizeWeight) => usePortraits.setState({ sizeWeight })}
          />
          <span>Applies to all automatic portraits. Manual picks stay fixed.</span>
        </section>
      )}
      <div className="portrait-grid">
        {person.chips.map(({ crop }, index) => (
          <button
            key={crop}
            aria-label={`Portrait ${index + 1}`}
            aria-pressed={crop === (chosen ?? automatic)}
            onClick={() => select(crop)}
          >
            <img src={fileUrl(crop)} alt="" loading="lazy" draggable={false} />
            {settings && automatic === crop && <span>Auto</span>}
          </button>
        ))}
      </div>
    </dialog>
  );
}
