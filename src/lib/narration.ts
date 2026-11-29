import type {Lesson} from './types';

export interface NarrationAsset {
 src:string;
 duration:number;
 segments:{start:number;end:number}[];
 source:{hook:string;transcript:string[]};
}
export type NarrationState={lessonId:string;status:'loading'|'playing'|'paused'|'ended'}|null;
type NarrationCallbacks={onState:(state:NarrationState)=>void;onProgress:(id:string,percent:number)=>void;onError:()=>void};

export function recordingFor(lesson:Pick<Lesson,'id'|'hook'|'transcript'>,manifest:Record<string,NarrationAsset>):NarrationAsset|null{
 const asset=manifest[lesson.id];
 if(!asset||asset.source.hook!==lesson.hook||asset.source.transcript.length!==lesson.transcript.length)return null;
 return asset.source.transcript.every((text,index)=>text===lesson.transcript[index])?asset:null;
}

export function videoPosition(seconds:number,asset:NarrationAsset,videoDuration:number){
 if(!Number.isFinite(seconds)||!Number.isFinite(videoDuration)||videoDuration<=0||!asset.segments.length)return {time:0,rate:1};
 const index=asset.segments.findIndex(s=>seconds<s.end);
 if(index<0)return {time:videoDuration,rate:1};
 const segment=asset.segments[index];
 const length=segment.end-segment.start;
 if(length<=0)return {time:0,rate:1};
 const frame=videoDuration/asset.segments.length;
 const fraction=Math.max(0,Math.min(1,(seconds-segment.start)/length));
 return {time:Math.min(videoDuration,(index+fraction)*frame),rate:Math.max(.25,Math.min(4,frame/length))};
}

/** Native audio only: no model downloads, speech synthesis, or API calls at runtime. */
export class NarrationPlayer {
 private audio:HTMLAudioElement|null=null;
 private video:HTMLVideoElement|null=null;
 private asset:NarrationAsset|null=null;
 private lessonId:string|null=null;
 private generation=0;
 private attempt=0;
 private detach:(()=>void)|null=null;
 private callbacks:NarrationCallbacks;
 constructor(callbacks:NarrationCallbacks){this.callbacks=callbacks}

 has(id:string){return this.lessonId===id&&this.audio!==null}
 private state(status:NonNullable<NarrationState>['status']){if(this.lessonId)this.callbacks.onState({lessonId:this.lessonId,status})}
 private sync(){
  if(!this.audio||!this.video||!this.asset||!Number.isFinite(this.video.duration)||this.video.duration<=0)return;
  const target=videoPosition(this.audio.currentTime,this.asset,this.video.duration);
  this.video.playbackRate=target.rate;
  if(Math.abs(this.video.currentTime-target.time)>.18)this.video.currentTime=target.time;
 }
 private async play(){
  const audio=this.audio,video=this.video,generation=this.generation,attempt=++this.attempt;
  if(!audio||!video)return;
  if(audio.ended){audio.currentTime=0;video.currentTime=0}
  this.state('loading');
  try{await audio.play()}
  catch{if(this.generation===generation&&this.audio===audio&&this.attempt===attempt){this.stop();this.callbacks.onError()}}
 }
 start(id:string,asset:NarrationAsset,audio:HTMLAudioElement,video:HTMLVideoElement){
  this.stop();
  this.audio=audio;this.video=video;this.asset=asset;this.lessonId=id;
  const generation=this.generation;
  const current=()=>this.audio===audio&&this.generation===generation;
  const playing=()=>{if(!current()||audio.paused)return;this.sync();this.state('playing');void video.play().catch(()=>{})};
  const waiting=()=>{if(!current()||audio.paused)return;video.pause();this.state('loading')};
  const paused=()=>{if(!current()||audio.ended||!audio.paused)return;this.attempt++;video.pause();this.state('paused')};
  const progress=()=>{if(!current())return;this.sync();const percent=Number.isFinite(audio.duration)&&audio.duration>0?Math.max(0,Math.min(100,audio.currentTime/audio.duration*100)):0;this.callbacks.onProgress(id,percent)};
  const ended=()=>{if(!current())return;video.pause();this.callbacks.onProgress(id,100);this.state('ended')};
  const failed=()=>{if(!current())return;this.stop();this.callbacks.onError()};
  const metadata=()=>{if(current())this.sync()};
  audio.addEventListener('playing',playing);audio.addEventListener('waiting',waiting);audio.addEventListener('pause',paused);audio.addEventListener('timeupdate',progress);audio.addEventListener('ended',ended);audio.addEventListener('error',failed);video.addEventListener('loadedmetadata',metadata);
  this.detach=()=>{audio.removeEventListener('playing',playing);audio.removeEventListener('waiting',waiting);audio.removeEventListener('pause',paused);audio.removeEventListener('timeupdate',progress);audio.removeEventListener('ended',ended);audio.removeEventListener('error',failed);video.removeEventListener('loadedmetadata',metadata)};
  video.pause();video.currentTime=0;audio.src=asset.src;audio.volume=.9;audio.playbackRate=1;
  void this.play();
 }
 toggle(){
  if(!this.audio)return;
  if(this.audio.paused||this.audio.ended){void this.play()}
  else{this.attempt++;this.audio.pause();this.video?.pause();this.state('paused')}
 }
 stop(){
  const audio=this.audio,video=this.video;
  this.generation++;
  this.attempt++;
  this.detach?.();this.detach=null;
  this.audio=null;this.video=null;this.asset=null;this.lessonId=null;
  if(video)video.playbackRate=1;
  if(audio){audio.pause();audio.removeAttribute('src');audio.load();this.callbacks.onState(null)}
 }
}
