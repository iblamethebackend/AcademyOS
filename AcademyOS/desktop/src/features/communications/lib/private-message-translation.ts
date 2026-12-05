import assets from './private-message-translation-assets.json';

export type MessageLanguage = 'en' | 'hi';

export function messageTranslationTarget(text: string): MessageLanguage | null {
  if (/(?=\p{Script=Devanagari})\p{Letter}/u.test(text)) return 'en';
  return /[a-z]/i.test(text) ? 'hi' : null;
}

export type TranslationProgress = 'preparing' | 'translating';

type WorkerMethod = 'initialize' | 'loadTranslationModel' | 'freeTranslationModel' | 'translate';
type TranslatedText = {target:{text:string}}[];

function createCall(worker: Worker, signal: AbortSignal) {
  let serial = 0;
  return function call<T>(name: WorkerMethod, args: unknown[], transfer: Transferable[] = []): Promise<T> {
    const id = ++serial;
    const deadline = AbortSignal.any([signal,AbortSignal.timeout(45000)]);
    return new Promise((resolve,reject)=>{
      function cleanUp() {
        worker.removeEventListener('message', receive);
        worker.removeEventListener('error', fail);
        worker.removeEventListener('messageerror', fail);
        deadline.removeEventListener('abort', fail);
      }
      function fail() {
        cleanUp();
        reject(new Error('The on-device translator could not finish.'));
      }
      function receive(event: MessageEvent<{id:number;result:T;error?:unknown}>) {
        if (event.data.id !== id) return;
        if (event.data.error) { fail(); return; }
        cleanUp();
        resolve(event.data.result);
      }
      if (deadline.aborted) { fail(); return; }
      worker.addEventListener('message',receive);
      worker.addEventListener('error',fail,{once:true});
      worker.addEventListener('messageerror',fail,{once:true});
      deadline.addEventListener('abort',fail,{once:true});
      try { worker.postMessage({id,name,args},transfer); }
      catch { fail(); }
    });
  };
}

export function createPrivateMessageTranslator() {
  const lifetime = new AbortController();
  let worker: Worker | undefined;
  let call: ReturnType<typeof createCall> | undefined;
  let loaded: MessageLanguage | undefined;
  let queue = Promise.resolve();

  function resetWorker() {
    worker?.terminate();
    worker = undefined;
    call = undefined;
    loaded = undefined;
  }

  function translate(text: string, target: MessageLanguage, progress: (value: TranslationProgress)=>void) {
    const task = queue.then(async ()=>{
      lifetime.signal.throwIfAborted();
      const source = target === 'en' ? 'hi' : 'en';
      const pair = {from:source,to:target};
      try {
        if (!call) {
          worker = new Worker(assets.assetPath+'translator-worker.js');
          call = createCall(worker,lifetime.signal);
          await call('initialize',[{cacheSize:0}]);
        }
        if (loaded !== target) {
          const signal = AbortSignal.any([lifetime.signal,AbortSignal.timeout(120000)]);
          // Every outbound request is for a fixed, public model asset and has no message data.
          const [model,shortlist,vocab] = await Promise.all(assets.models[target].map(async ({file,integrity})=>{
            const response = await fetch(assets.assetPath+file,{integrity,signal,credentials:'omit',cache:'force-cache'});
            if (!response.ok) throw new Error('A translation model could not be downloaded.');
            return response.arrayBuffer();
          }));
          if (loaded) await call('freeTranslationModel',[{from:target,to:source}]);
          await call('loadTranslationModel',[pair,{model,shortlist,vocabs:[vocab]}],[model,shortlist,vocab]);
          loaded = target;
        }
        progress('translating');
        const [translated] = await call<TranslatedText>('translate',[{
          models:[pair],
          texts:[{text,html:false,qualityScores:false}],
        }]);
        if (!translated?.target.text.trim()) throw new Error('The translation was empty.');
        return translated.target.text;
      } catch (error) {
        resetWorker();
        throw error;
      }
    });
    queue = task.then(()=>{},()=>{});
    return task;
  }

  return {translate,close:()=>{
    lifetime.abort();
    resetWorker();
  }};
}

export type PrivateMessageTranslator = ReturnType<typeof createPrivateMessageTranslator>;
