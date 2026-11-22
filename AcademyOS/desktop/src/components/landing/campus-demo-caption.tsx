'use client';

import {useState} from 'react';
import {DashIcon as Icon} from '../dashboard-icons';
import {RainbowLoader} from '../ui/rainbow-loader';
import {usePublicSettings} from './marketing-shell';
import './campus-demo-caption.css';

const captions = {
  prompt: 'Show the main campus team',
  loading: 'Opening the sample roster…',
  result: 'Main campus · 24 team members',
} as const;

export function CampusDemoCaption() {
  const {paused: motionReduced} = usePublicSettings();
  const [phase, setPhase] = useState<keyof typeof captions>('prompt');
  const [paused, setPaused] = useState(false);
  const visiblePhase = motionReduced ? 'result' : phase;
  const finished = visiblePhase === 'result';
  const control = finished ? 'Replay' : paused ? 'Resume' : 'Pause';

  return <div className="os-demo-caption os-walkthrough" data-stage={visiblePhase} data-paused={paused}>
    <span className="os-walk-title"><i aria-hidden="true"/>Interactive campus demo</span>
    <div className="os-walk-sample">
      <span className="os-walk-script" aria-label={'Sample roster. ' + captions.result} role="img">
        <span className="os-walk-symbol" aria-hidden="true">{visiblePhase==='loading'?<RainbowLoader size="inline"/>:<Icon name={finished?'check':'people'} size={14}/>}</span>
        <span key={visiblePhase} className="os-walk-line" aria-hidden="true" onAnimationEnd={event => {
          if (event.target !== event.currentTarget || motionReduced) return;
          if (phase === 'prompt') setPhase('loading');
          if (phase === 'loading') setPhase('result');
        }}>{captions[visiblePhase]}</span>
      </span>
      {!motionReduced && <button className="os-walk-control" type="button" aria-label={control + ' campus walkthrough'} title={control + ' campus walkthrough'} onClick={() => {
        if (finished) {
          setPaused(false);
          setPhase('prompt');
        } else setPaused(!paused);
      }}>{control}</button>}
    </div>
  </div>;
}
