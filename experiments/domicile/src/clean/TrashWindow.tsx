import { BuiltinGlyph } from "./icons";

export const TrashWindow = () => (
  <div className="clean-empty-state">
    <div className="clean-about-icon">
      <BuiltinGlyph name="trash" />
    </div>
    <h1>Trash is Empty</h1>
    <p>Items moved to Trash will appear here.</p>
  </div>
);
