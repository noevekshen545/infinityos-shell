import { BuiltinGlyph } from "./icons";

export const AboutWindow = ({
  onOpenCursorLab,
}: {
  onOpenCursorLab: () => void;
}) => (
  <div className="clean-about">
    <div className="clean-about-icon">
      <BuiltinGlyph name="cursor" />
    </div>
    <h1>InfinityOS</h1>
    <h2>Clean Shell v2</h2>
    <p>
      Minimal macOS-style desktop written from scratch to isolate cursor
      behaviour.
    </p>
    <dl className="clean-about-list">
      <dt>Shell</dt>
      <dd>Clean v2 — no v1 imports</dd>
      <dt>Cursor</dt>
      <dd>Native theme · CSS shapes only</dd>
      <dt>Compositor</dt>
      <dd>Domicile</dd>
    </dl>
    <button className="clean-btn primary" type="button" onClick={onOpenCursorLab}>
      Open Cursor Lab
    </button>
  </div>
);
