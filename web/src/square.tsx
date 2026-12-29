/** The empty square before something that waits to be done. */
export const Square = ({ on, label, act }: { on: boolean; label: string; act: () => void }) => (
  <button className="sq" role="checkbox" aria-checked={on} aria-label={label} onClick={(e) => { e.stopPropagation(); act(); }}><i><svg width="10" height="8" viewBox="0 0 10 8" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M1 4l3 3 5-6" /></svg></i></button>
);
