import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {NarrationPlayer,recordingFor,videoPosition} from '../src/lib/narration.ts';

const source={hook:'A complete idea.',transcript:['First idea.','Second idea.','Third idea.']};
const asset={src:'/narration/test.mp3',duration:24,segments:[{start:0,end:10},{start:10,end:16},{start:16,end:24}],source};
class Media extends EventTarget{
 currentTime=0;duration=24;playbackRate=1;volume=1;paused=true;ended=false;src='';
 play(){this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve()}
 pause(){const changed=!this.paused;this.paused=true;if(changed)this.dispatchEvent(new Event('pause'))}
 removeAttribute(name){if(name==='src')this.src=''}
 load(){this.currentTime=0;this.ended=false}
}
function setup(){
 const states=[],progress=[],errors=[];
 const player=new NarrationPlayer({onState:s=>states.push(s),onProgress:(...p)=>progress.push(p),onError:()=>errors.push('error')});
 const audio=new Media(),video=new Media();video.duration=18;
 return {player,audio,video,states,progress,errors};
}
test('recordings are only used for the exact published script they narrate',()=>{
 const lesson={id:'one',...source};
 assert.equal(recordingFor(lesson,{one:asset}),asset);
 assert.equal(recordingFor({...lesson,id:'unknown'},{one:asset}),null);
 assert.equal(recordingFor({...lesson,hook:'Updated facts'},{one:asset}),null);
 assert.equal(recordingFor({...lesson,transcript:['New content']},{one:asset}),null);
});
test('visual timing follows each spoken idea rather than running ahead of narration',()=>{
 assert.deepEqual(videoPosition(5,asset,18),{time:3,rate:.6});
 assert.deepEqual(videoPosition(13,asset,18),{time:9,rate:1});
 assert.deepEqual(videoPosition(20,asset,18),{time:15,rate:.75});
 assert.equal(videoPosition(100,asset,18).time,18);
 assert.equal(videoPosition(-1,asset,18).time,0);
 assert.deepEqual(videoPosition(NaN,asset,18),{time:0,rate:1});
});
test('pause, resume, and replay control the same audio and video together',async()=>{
 const {player,audio,video,states}=setup();
 player.start('one',asset,audio,video);
 assert.equal(states.at(-1).status,'playing');assert.equal(video.paused,false);
 player.toggle();assert.equal(audio.paused,true);assert.equal(video.paused,true);
 player.toggle();assert.equal(audio.paused,false);assert.equal(video.paused,false);
 audio.ended=true;audio.currentTime=24;audio.paused=true;audio.dispatchEvent(new Event('ended'));
 assert.equal(states.at(-1).status,'ended');assert.equal(video.paused,true);
 player.toggle();assert.equal(audio.currentTime,0);assert.equal(video.currentTime,0);
 player.stop();assert.equal(audio.src,'');assert.equal(video.playbackRate,1);assert.equal(player.has('one'),false);
});
test('switching lessons cancels old audio and ignores stale callbacks',async()=>{
 const {player,audio,video,states,errors}=setup();
 let reject;
 audio.play=()=>new Promise((_,failure)=>{reject=failure});
 player.start('one',asset,audio,video);
 const nextAudio=new Media(),nextVideo=new Media();nextVideo.duration=18;
 player.start('two',asset,nextAudio,nextVideo);
 reject(new Error('Old playback was interrupted'));
 await new Promise(resolve=>setImmediate(resolve));
 audio.dispatchEvent(new Event('error'));
 assert.equal(errors.length,0);assert.equal(player.has('two'),true);assert.equal(states.at(-1).lessonId,'two');assert.equal(audio.paused,true);
});
test('failed playback clears state and exposes a retry without reverting to the robot voice',async()=>{
 const {player,audio,video,errors,states}=setup();
 audio.play=()=>Promise.reject(new Error('Playback blocked'));
 player.start('one',asset,audio,video);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(errors.length,1);assert.equal(states.at(-1),null);assert.equal(audio.paused,true);assert.equal(player.has('one'),false);
});
test('pausing while audio is loading cancels the pending play without an error or a restart',async()=>{
 const {player,audio,video,states,errors}=setup();
 let reject;
 audio.play=()=>{audio.paused=false;return new Promise((_,failure)=>{reject=failure})};
 player.start('one',asset,audio,video);
 player.toggle();
 reject(new Error('Play was interrupted by the user pausing'));
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(errors.length,0);assert.equal(player.has('one'),true);assert.equal(states.at(-1).status,'paused');
 audio.play=Media.prototype.play;
 player.toggle();assert.equal(states.at(-1).status,'playing');
});
test('all 25 published lessons have complete bundled recordings and three timed ideas',async()=>{
 const manifest=JSON.parse(await readFile(new URL('../src/lib/narration-manifest.json',import.meta.url),'utf8'));
 const original=JSON.parse(await readFile(new URL('../scripts/curriculum-source.json',import.meta.url),'utf8'));
 assert.equal(Object.keys(manifest).length,25);
 for(const chapter of original.chapters){
  const id='data140-ch'+String(chapter.chapter).padStart(2,'0');
  const recording=recordingFor({id,hook:chapter.hook,transcript:chapter.frames},manifest);
  assert.ok(recording,id);assert.match(recording.src,/^\/narration\/data140-ch\d{2}-[a-f0-9]{10}\.mp3$/);
  assert.ok((await stat(new URL('../public'+recording.src,import.meta.url))).size>10000);
  assert.ok(recording.duration>5&&recording.duration<90);
  assert.equal(recording.segments.length,3);
  assert.equal(recording.segments[0].start,0);
  assert.ok(Math.abs(recording.segments.at(-1).end-recording.duration)<.15);
 }
});
