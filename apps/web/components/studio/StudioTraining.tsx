'use client';

/**
 * The Training videos pane, which the care strip used to hold, kept for the
 * pages that open it (the Library's "Training videos" folder, `openTraining`).
 * The teacher's frame has no care strip, so the pane lives here on its own.
 */
import { useEffect, useRef, useState } from 'react';

import { OPEN_TRAINING_EVENT } from '../../lib/care';
import { NavIcon } from '../NavIcon';
import { TrainingVideos } from '../TrainingVideos';

export function StudioTraining(): React.ReactElement {
  const [training, setTraining] = useState(false);
  const pane = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const onTraining = (): void => {
      setTraining(true);
      if (pane.current?.open !== true) pane.current?.showModal();
    };
    window.addEventListener(OPEN_TRAINING_EVENT, onTraining);
    return () => window.removeEventListener(OPEN_TRAINING_EVENT, onTraining);
  }, []);
  return (
    <dialog
      ref={pane}
      className="care-train"
      aria-labelledby="care-train-title"
      data-testid="care-train"
      onClose={() => setTraining(false)}
      onClick={(e) => { if (e.target === pane.current) pane.current?.close(); }}
    >
      {training ? (
        <div className="care-train__body">
          <div className="care-train__head">
            <h2 id="care-train-title" className="care-train__title"><NavIcon name="play" /> Training videos</h2>
            <button type="button" className="care-train__close" onClick={() => pane.current?.close()} data-testid="care-train-close">
              <NavIcon name="close" />
              <span className="visually-hidden">Close training videos</span>
            </button>
          </div>
          <p className="know__hint">Short walkthroughs for the whole platform.</p>
          <TrainingVideos />
        </div>
      ) : null}
    </dialog>
  );
}
