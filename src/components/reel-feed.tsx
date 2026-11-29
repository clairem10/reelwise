'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Bookmark,Volume2,ArrowUpRight,Play,Pause,RotateCcw,Square} from 'lucide-react';
import type {Lesson} from '@/lib/types';
import {NarrationPlayer,recordingFor,type NarrationAsset,type NarrationState} from '@/lib/narration';
import recordings from '@/lib/narration-manifest.json';

type Props={
 lessons:Lesson[];activeId:string;suspended?:boolean;bookmarks:Set<string>;passed:Set<string>;
 onActive:(id:string)=>void;onSave:(id:string)=>void;onQuiz:(lesson:Lesson)=>void;
 onWatch:(id:string,seconds:number)=>void;notify:(message:string)=>void;
};
const manifest:Record<string,NarrationAsset>=recordings;

export function ReelFeed({lessons,activeId,suspended=false,bookmarks,passed,onActive,onSave,onQuiz,onWatch,notify}:Props){
 const feed=useRef<HTMLDivElement>(null),audio=useRef<HTMLAudioElement>(null);
 const videos=useRef(new Map<string,HTMLVideoElement>());
 const [paused,setPaused]=useState<Record<string,boolean>>({});
 const [times,setTimes]=useState<Record<string,number>>({});
 const [voice,setVoice]=useState<NarrationState>(null);
 const narrator=useMemo(()=>new NarrationPlayer({
  onState:setVoice,
  onProgress:(id,percent)=>setTimes(previous=>({...previous,[id]:percent})),
  onError:()=>notify('The narration couldn’t play. Check your connection and tap Listen to try again.')
 }),[notify]);

 const play=useCallback((id:string)=>{
  narrator.stop();
  videos.current.forEach((video,key)=>{if(key!==id||suspended)video.pause()});
  const video=videos.current.get(id);
  if(video&&!suspended&&!document.hidden&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)void video.play().catch(()=>{});
 },[narrator,suspended]);

 useLayoutEffect(()=>{
  const root=feed.current,target=root?.querySelector<HTMLElement>(`[data-lesson="${activeId}"]`);
  if(root&&target&&Math.abs(target.offsetTop-root.scrollTop)>root.clientHeight*.6)root.scrollTo({top:target.offsetTop,behavior:'instant'});
  play(activeId);
 },[activeId,play]);

 useEffect(()=>{
  const root=feed.current;if(!root)return;
  const observer=new IntersectionObserver(entries=>{
   if(!root.isConnected||!root.clientHeight)return;
   const bounds=root.getBoundingClientRect();
   for(const entry of entries){
    const rect=entry.target.getBoundingClientRect();
    const visible=Math.min(rect.bottom,bounds.bottom)-Math.max(rect.top,bounds.top);
    if(entry.isIntersecting&&visible>root.clientHeight*.7)onActive((entry.target as HTMLElement).dataset.lesson!);
   }
  },{root,threshold:.7});
  root.querySelectorAll('[data-lesson]').forEach(el=>observer.observe(el));
  return()=>observer.disconnect();
 },[onActive]);

 useEffect(()=>{
  const current=videos.current;
  const visible=()=>{if(document.hidden){narrator.stop();current.forEach(video=>video.pause())}else play(activeId)};
  document.addEventListener('visibilitychange',visible);
  return()=>{document.removeEventListener('visibilitychange',visible);narrator.stop();current.forEach(video=>video.pause())};
 },[activeId,play,narrator]);

 function toggle(id:string){
  if(suspended)return;
  if(narrator.has(id)){narrator.toggle();return}
  const video=videos.current.get(id);if(!video)return;
  if(video.paused){if(video.ended)video.currentTime=0;void video.play().catch(()=>notify('Playback could not start. Try tapping the video.'))}
  else video.pause();
 }
 function narrate(lesson:Lesson,restart=false){
  if(suspended)return;
  if(narrator.has(lesson.id)&&!restart){
   if(voice?.status==='ended')narrator.toggle();
   else narrator.stop();
   return;
  }
  const asset=recordingFor(lesson,manifest),video=videos.current.get(lesson.id);
  if(!asset||!video||!audio.current){notify('This lesson’s new narration is not available yet. You can read its transcript below.');return}
  narrator.start(lesson.id,asset,audio.current,video);
 }

 return <div className="feed" ref={feed} tabIndex={0} aria-label="Scrollable lesson videos" data-voice-state={voice?.status??'off'} data-narrating={voice?.lessonId??''} onKeyDown={event=>{
  if(event.target!==event.currentTarget||!['ArrowDown','ArrowUp'].includes(event.key))return;
  event.preventDefault();
  const index=lessons.findIndex(lesson=>lesson.id===activeId);
  const next=lessons[Math.max(0,Math.min(lessons.length-1,index+(event.key==='ArrowDown'?1:-1)))];
  if(next)onActive(next.id);
 }}>
  <audio ref={audio} preload="none" aria-hidden="true"/>
  {lessons.map((lesson,index)=>{
   const voiceOn=voice?.lessonId===lesson.id;
   return <section key={lesson.id} data-lesson={lesson.id} className="reel" aria-label={`Chapter ${lesson.position}: ${lesson.title}`}>
    <video ref={video=>{if(video)videos.current.set(lesson.id,video);else videos.current.delete(lesson.id)}} playsInline muted preload={index===0?'metadata':'none'} src={lesson.video_path} aria-label={lesson.title} onClick={()=>toggle(lesson.id)}
     onPlay={()=>setPaused(previous=>({...previous,[lesson.id]:false}))}
     onPause={event=>{setPaused(previous=>({...previous,[lesson.id]:true}));onWatch(lesson.id,Math.floor(event.currentTarget.currentTime))}}
     onEnded={event=>{setPaused(previous=>({...previous,[lesson.id]:true}));onWatch(lesson.id,Math.floor(event.currentTarget.duration))}}
     onTimeUpdate={event=>{
      if(narrator.has(lesson.id))return;
      const {duration,currentTime}=event.currentTarget;
      const percent=Number.isFinite(duration)&&duration>0&&Number.isFinite(currentTime)?Math.max(0,Math.min(100,currentTime/duration*100)):0;
      setTimes(previous=>({...previous,[lesson.id]:percent}));
     }}
     onError={()=>notify('This video couldn’t load. Check your connection and try refreshing.')}
    />
    <div className="video-actions">
     <button onClick={()=>toggle(lesson.id)} aria-label={times[lesson.id]>=99?'Replay lesson':paused[lesson.id]?'Play video':'Pause video'}>{times[lesson.id]>=99?<RotateCcw size={16}/>:paused[lesson.id]?<Play size={16}/>:<Pause size={16}/>}</button>
     <button className={voiceOn?'on':''} aria-pressed={voiceOn} onClick={()=>narrate(lesson)} aria-label={voiceOn?(voice.status==='ended'?'Replay narration':'Stop narration'):'Listen to lesson'}>{voiceOn&&voice.status!=='ended'?<Square size={14}/>:<Volume2 size={16}/>}<small>{voiceOn?(voice.status==='loading'?'Loading':voice.status==='ended'?'Replay':'Voice on'):'Listen'}</small></button>
     <button className={bookmarks.has(lesson.id)?'on':''} aria-pressed={bookmarks.has(lesson.id)} aria-label="Save lesson" onClick={()=>onSave(lesson.id)}><Bookmark size={16} fill={bookmarks.has(lesson.id)?'currentColor':'none'}/><small>Save</small></button>
     <a href={lesson.source_url} target="_blank" rel="noreferrer" aria-label="Read original chapter"><ArrowUpRight size={16}/><small>Read</small></a>
    </div>
    <div className="reel-bottom">
     <div className="author"><span className="mini-logo">r</span><strong>Ch {lesson.position} · {lesson.topic}</strong></div>
     {lesson.embed_url&&<button className="pill peach watch-narrated" onClick={()=>narrate(lesson,true)}>Watch with narration <Volume2 size={14}/></button>}
     <button className={`pill ${passed.has(lesson.id)?'mint':''}`} onClick={()=>{narrator.stop();videos.current.get(lesson.id)?.pause();onQuiz(lesson)}}>{passed.has(lesson.id)?'✓ Check passed':'Quick check'}<span>→</span></button>
     <details className="transcript" onToggle={event=>{if(event.currentTarget.open){narrator.stop();videos.current.get(lesson.id)?.pause()}}}>
      <summary>Read transcript & formula</summary>
      <div><strong>{lesson.title}</strong>{lesson.transcript.map((text,i)=><p key={i}>{text}</p>)}<p>{lesson.formula}</p></div>
     </details>
     <p className="swipe-hint">{index<lessons.length-1?'Swipe up to keep learning ↑':'Last chapter · open Course to review'}</p>
     <div className="timebar" aria-hidden="true"><i style={{width:`${times[lesson.id]||0}%`}}/></div>
    </div>
   </section>;
  })}
 </div>;
}
