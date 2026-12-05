'use client';

import {useId,useState} from 'react';
import {messageTranslationTarget,type MessageLanguage,type PrivateMessageTranslator,type TranslationProgress} from '@/features/communications/lib/private-message-translation';

export function ParentTeacherMessageText({text,translate}:{
  text:string;
  translate:PrivateMessageTranslator['translate'];
}) {
  const textId = useId();
  const [translation,setTranslation] = useState('');
  const [showTranslation,setShowTranslation] = useState(false);
  const [progress,setProgress] = useState<TranslationProgress>();
  const [failed,setFailed] = useState(false);
  const target = messageTranslationTarget(text);

  async function toggle(target: MessageLanguage) {
    if (progress) return;
    if (translation) {
      setShowTranslation(current=>!current);
      return;
    }
    setFailed(false);
    setProgress('preparing');
    try {
      const result = await translate(text,target,setProgress);
      setTranslation(result);
      setShowTranslation(true);
    } catch {
      setFailed(true);
    } finally {
      setProgress(undefined);
    }
  }

  const language = target === 'hi' ? 'Hindi' : 'English';
  const action = showTranslation ? 'Show original' : 'Translate to '+language;
  return <>
    {showTranslation && <small className="ptm-translation-label">Machine translation ({language})</small>}
    <p id={textId} lang={showTranslation ? target ?? undefined : target === 'en' ? 'hi' : undefined} aria-live="polite">
      {showTranslation ? translation : text}
    </p>
    {target && <button type="button" className="text-button ptm-translate-button" aria-controls={textId}
      disabled={Boolean(progress)} onClick={()=>void toggle(target)}>
      {progress === 'preparing' ? 'Preparing translation…' : progress ? 'Translating…' : action}
    </button>}
    {progress === 'preparing' && <small className="ptm-translation-feedback" role="status">
      First use may download a language pack.
    </small>}
    {failed && <small className="ptm-translation-feedback" role="status">
      Translation is unavailable right now. Try again.
    </small>}
  </>;
}
