import { MathUtils, Vector3 } from 'three';
import type { CameraPose, Point3 } from './types';
import { defaultVehicle, vehicleSpecs, type VehicleKind } from './vehicles';

export type FreeMode = 'walk' | 'fly';
type Movement = { forward: number; right: number; up: number; brake?:boolean };
type GroundHeight = (x: number, z: number) => number;
type Passage = (from: Point3, to: Point3) => boolean;

// Clockwise from campus north. Speeds and distances use the model's 1.5 units per metre.
export type Ride = { kind:VehicleKind; heading:number; speed:number; steer:number; braking:boolean; distance:number };

export class FreeView {
  private position: Vector3;
  private yaw: number;
  private pitch: number;
  private vehicle:Ride|null=null;
  private selected:VehicleKind=defaultVehicle;
  get ride(){ return this.vehicle; }
  /** The vehicle that F mounts, or that is currently being ridden. */
  get vehicleKind(){ return this.vehicle?.kind ?? this.selected; }
  toggleRide(kind:VehicleKind=this.vehicleKind){
    if(this.mode!=='walk')return;
    if(this.vehicle){
      this.yaw=-this.vehicle.heading;
      this.vehicle=null;
    }else{
      this.selected=kind;
      this.vehicle={kind,heading:-this.yaw,speed:0,steer:0,braking:false,distance:0};
      this.pitch=MathUtils.clamp(this.pitch,-.4,.3);
    }
  }
  /** Pick a vehicle while on foot; it becomes the next one mounted with F. */
  selectVehicle(kind:VehicleKind){
    this.selected=kind;
  }
  /**
   * Swap the vehicle under the rider without teleporting. Heading and world
   * position stay put; speed is rescaled to the new vehicle's pacing so the
   * swap never produces a sudden lurch.
   */
  switchRide(kind:VehicleKind){
    if(this.mode!=='walk'||!this.vehicle)return false;
    if(this.vehicle.kind===kind)return false;
    const from=vehicleSpecs[this.vehicle.kind], to=vehicleSpecs[kind];
    const ratio=from.boostSpeed>0?to.boostSpeed/from.boostSpeed:1;
    this.vehicle.kind=kind;
    this.vehicle.speed=MathUtils.clamp(this.vehicle.speed*ratio,-to.reverseSpeed,to.boostSpeed);
    this.vehicle.steer=0;
    this.vehicle.braking=false;
    this.vehicle.distance=0;
    this.selected=kind;
    this.yaw=-this.vehicle.heading;
    this.pitch=MathUtils.clamp(this.pitch,-.4,.3);
    return true;
  }
  stopRide(){
    if(this.vehicle)Object.assign(this.vehicle,{ speed:0, steer:0, braking:false, distance:0 });
  }
  centreRide(){
    if(this.vehicle){this.yaw=-this.vehicle.heading;this.pitch=0;}
  }
  constructor(start: CameraPose, readonly mode: FreeMode = 'fly', private ground: GroundHeight = () => 0, private passage: Passage = () => true) {
    this.position = new Vector3(...start.position);
    const direction = new Vector3(...start.target).sub(this.position).normalize();
    this.yaw = Math.atan2(-direction.x, -direction.z);
    this.pitch = MathUtils.clamp(Math.asin(direction.y), -1.35, 1.35);
    this.constrain();
  }
  get pose(): CameraPose {
    const direction = new Vector3(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    return { position: this.position.toArray() as Point3, target: this.position.clone().addScaledVector(direction, 40).toArray() as Point3 };
  }
  look(yaw: number, pitch: number) {
    this.yaw = MathUtils.euclideanModulo(this.yaw + yaw, Math.PI * 2);
    this.pitch = MathUtils.clamp(this.pitch + pitch, -1.35, 1.35);
  }
  /** 飞行玩法附加的离地高度（由规则引擎逐帧同步）。 */
  private lift = 0;
  setLift(lift: number) {
    this.lift = MathUtils.clamp(Number.isFinite(lift) ? lift : 0, 0, 4);
    this.constrain();
  }
  /** 将权威位置同步回漫游控制器，不打断按键与镜头朝向。 */
  moveTo(x: number, z: number, lift = this.lift) {
    this.lift = MathUtils.clamp(Number.isFinite(lift) ? lift : 0, 0, 4);
    this.position.set(x, this.ground(x, z) + 2.2 + this.lift, z);
  }
  private constrain() {
    // No map-edge air wall: walking and driving can leave the plotted campus.
    const floor = this.ground(this.position.x, this.position.z);
    this.position.y = this.mode === 'walk' ? floor + 2.2 + this.lift : MathUtils.clamp(this.position.y, floor + 3, 900);
  }
  private drive(bike:Ride, input:Movement, dt:number, fast:boolean, looking:boolean) {
    const spec=vehicleSpecs[bike.kind]??vehicleSpecs.scooter;
    const throttle=MathUtils.clamp(input.forward,-1,1);
    const turn=MathUtils.clamp(input.right,-1,1);
    const reversing=throttle*bike.speed<0;
    bike.braking=!!input.brake||reversing;
    const target=bike.braking?0:throttle*(throttle<0?spec.reverseSpeed:fast?spec.boostSpeed:spec.maxSpeed);
    const accel=input.brake?spec.brake:reversing?spec.reverseAccel:throttle===0?spec.coast:fast?spec.boostAccel:spec.accel;
    const old=bike.speed;
    bike.speed+=MathUtils.clamp(target-old,-accel*dt,accel*dt);
    bike.steer=MathUtils.damp(bike.steer,turn,11,dt);
    // Allow a walking-speed turn on the spot. At speed, limit the yaw rate
    // and integrate the arc at its midpoint so steering never causes strafing.
    const yawRate=spec.turnLow-(spec.turnLow-spec.turnHigh)*MathUtils.smoothstep(Math.abs(bike.speed),spec.turnStart,spec.turnEnd);
    const change=bike.steer*yawRate*dt*(bike.speed<-.1?-1:1);
    const angle=bike.heading+change/2;
    bike.heading+=change;
    this.yaw-=change;
    if (!looking && Math.abs(bike.speed)>.2) {
      const offset=this.yaw+bike.heading;
      this.yaw=-bike.heading+Math.atan2(Math.sin(offset),Math.cos(offset))*Math.exp(-dt*5);
    }
    const distance=(old+bike.speed)*.5*dt;
    bike.distance=0;
    if(Math.abs(distance)<1e-7)return;
    const dx=Math.sin(angle),dz=-Math.cos(angle);
    const from=this.position.toArray() as Point3;
    const nx=from[0]+dx*distance;
    const nz=from[2]+dz*distance;
    // Sweep to the leading wheel/bumper, including its tyre. Walls already
    // have a margin for vehicle width. Always allow backing out.
    const nose=distance>0?spec.nose:spec.tail;
    if(!this.passage(from,[nx+dx*nose,from[1],nz+dz*nose])){
      bike.speed=0;bike.braking=true;
      return;
    }
    this.position.set(nx,from[1],nz);
    bike.distance=distance;
    this.constrain();
  }
  move(input: Movement, delta: number, fast = false, looking=false) {
    if (!Number.isFinite(delta) || delta <= 0) return;
    if (this.vehicle) return this.drive(this.vehicle,input,Math.min(delta,.1),fast,looking);
    const movement = new Vector3(
      -Math.sin(this.yaw) * input.forward + Math.cos(this.yaw) * input.right,
      this.mode === 'fly' ? input.up : 0,
      -Math.cos(this.yaw) * input.forward - Math.sin(this.yaw) * input.right,
    );
    if (movement.lengthSq() === 0) return;
    const strength = Math.min(1, movement.length());
    movement.normalize().multiplyScalar((this.mode === 'walk' ? 3.65 : 55) * (fast ? 2.4 : 1) * strength * Math.min(delta, .1));
    const previous = this.position.clone();
    const next = previous.clone().add(movement);
    if (this.mode === 'fly' || this.passage(previous.toArray() as Point3, next.toArray() as Point3)) this.position.copy(next);
    else {
      // Slide along a wall instead of getting stuck when walking diagonally.
      const across = previous.clone().add(new Vector3(movement.x, 0, 0));
      if (this.passage(previous.toArray() as Point3, across.toArray() as Point3)) this.position.copy(across);
      const along = this.position.clone().add(new Vector3(0, 0, movement.z));
      if (this.passage(this.position.toArray() as Point3, along.toArray() as Point3)) this.position.copy(along);
    }
    this.constrain();
  }
}

const keyActions: Record<string, string> = {
  KeyW:'forward', ArrowUp:'forward', KeyS:'back', ArrowDown:'back',
  KeyA:'left', ArrowLeft:'left', KeyD:'right', ArrowRight:'right', KeyQ:'down', KeyE:'up',
};

export function bindFreeView(surface: HTMLElement, panel: HTMLElement, exit: () => void, ground?: GroundHeight, passage?: Passage) {
  let view: FreeView | null = null;
  const keys = new Set<string>();
  const holds = new Map<number, string>();
  const stick = panel.querySelector<HTMLElement>('#walk-stick');
  let stickId: number | undefined, forward = 0, right = 0;
  function resetStick() {
    const id=stickId;
    stickId=undefined; forward=right=0;
    stick?.style.removeProperty('--dx'); stick?.style.removeProperty('--dy');
    if (id!==undefined && stick?.hasPointerCapture?.(id)) stick.releasePointerCapture(id);
  }
  let drag: { id: number; x: number; y: number } | null = null;
  const abort = new AbortController();
  const options = { signal: abort.signal };
  const clear = () => {
    const capturedDrag = drag?.id;
    const capturedButtons = [...holds.keys()];
    keys.clear(); holds.clear(); drag = null; resetStick(); view?.stopRide();
    if (capturedDrag !== undefined && surface.hasPointerCapture?.(capturedDrag)) surface.releasePointerCapture(capturedDrag);
    for (const id of capturedButtons) for (const button of panel.querySelectorAll<HTMLElement>('[data-free-move]')) {
      if (button.hasPointerCapture?.(id)) button.releasePointerCapture(id);
    }
  };
  const blocked = () => !!document.querySelector('dialog[open]') || document.hidden;
  const allowedFocus = () => document.activeElement === surface || panel.contains(document.activeElement)
    || (view?.mode === 'walk' && !!document.activeElement?.closest('.environment-switch'));
  window.addEventListener('keydown', event => {
    if (!view || !allowedFocus() || blocked()) return;
    if (event.code === 'Escape') { event.preventDefault(); exit(); return; }
    if (event.code==='Space' && view.ride && document.activeElement?.tagName!=='BUTTON') {
      event.preventDefault(); keys.add(event.code); return;
    }
    if (keyActions[event.code] || event.code.startsWith('Shift')) { event.preventDefault(); keys.add(event.code); }
  }, options);
  window.addEventListener('keyup', event => { keys.delete(event.code); }, options);
  window.addEventListener('blur', clear, options);
  document.addEventListener('visibilitychange', clear, options);
  document.addEventListener('focusin', () => { if (!allowedFocus()) clear(); }, options);
  document.addEventListener('pointerdown', event => {
    if (event.target !== surface && !panel.contains(event.target as Node)) clear();
  }, options);
  surface.addEventListener('pointerdown', event => {
    if (!view || event.button !== 0 || blocked()) return;
    if (drag) { clear(); return; }
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
    surface.focus({preventScroll:true}); surface.setPointerCapture?.(event.pointerId);
  }, options);
  surface.addEventListener('pointermove', event => {
    if (!view || !drag || drag.id !== event.pointerId) return;
    view.look(-(event.clientX-drag.x)*.004, -(event.clientY-drag.y)*.004);
    drag.x=event.clientX; drag.y=event.clientY;
  }, options);
  function steer(event:PointerEvent){
    if(!stick || event.pointerId!==stickId) return;
    const r=stick.getBoundingClientRect();
    const dx=(event.clientX-r.left-r.width/2)/(r.width*.35);
    const dy=(event.clientY-r.top-r.height/2)/(r.height*.35);
    const k=Math.max(1,Math.hypot(dx,dy));
    const sideways=stick.closest('.experience')?.getAttribute('data-forced-landscape')==='true';
    right=(sideways?dy:dx)/k; forward=(sideways?dx:-dy)/k;
    stick.style.setProperty('--dx',right*35+'%');
    stick.style.setProperty('--dy',-forward*35+'%');
  }
  stick?.addEventListener('pointerdown',event=>{
    if (view?.mode!=='walk'||blocked()||stickId!==undefined) return;
    event.preventDefault(); stickId=event.pointerId;
    stick.setPointerCapture?.(stickId); steer(event);
  }, options);
  stick?.addEventListener('pointermove',steer,options);
  panel.addEventListener('pointerdown', event => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-free-move]');
    if (!view || !button || blocked()) return;
    event.preventDefault(); holds.set(event.pointerId, button.dataset.freeMove!);
    button.setPointerCapture?.(event.pointerId);
  }, options);
  const release = (event: PointerEvent) => {
    if (event.pointerId===stickId) resetStick();
    holds.delete(event.pointerId);
    if (drag?.id === event.pointerId) drag = null;
  };
  window.addEventListener('pointerup', release, options);
  window.addEventListener('pointercancel', release, options);
  panel.addEventListener('lostpointercapture', release, options);
  surface.addEventListener('lostpointercapture', release, options);
  // Keyboard activation of the direction pad makes one deliberate step.
  panel.addEventListener('click', event => {
    if (!view || event.detail !== 0 || blocked()) return;
    const action = (event.target as HTMLElement).closest<HTMLElement>('[data-free-move]')?.dataset.freeMove;
    if (action) step(new Set([action]), .1);
  }, options);
  function step(actions: Set<string>, delta: number) {
    const axis = (positive: string, negative: string) => Number(actions.has(positive))-Number(actions.has(negative));
    view?.move({forward:forward+axis('forward','back'),right:right+axis('right','left'),up:axis('up','down'),
      brake:keys.has('Space') || actions.has('brake')},delta,
      keys.has('ShiftLeft') || keys.has('ShiftRight') || actions.has('run') || Math.hypot(right,forward)>.93,!!drag);
  }
  return {
    get pose() { return view?.pose ?? null; },
    get mode() { return view?.mode ?? null; },
    get ride(){return view?.ride??null;},
    get vehicleKind(){return view?.vehicleKind??defaultVehicle;},
    toggleRide(kind?:VehicleKind){if(view?.mode==='walk'){clear();view.toggleRide(kind);surface.focus({preventScroll:true});}},
    selectVehicle(kind:VehicleKind){view?.selectVehicle(kind);},
    switchRide(kind:VehicleKind){
      if(view?.mode!=='walk')return false;
      if(!view.ride)return false;
      const changed=view.switchRide(kind);
      if(changed)surface.focus({preventScroll:true});
      return changed;
    },
    centreRide(){view?.centreRide();},
    setLift(lift: number){view?.setLift(lift);},
    moveTo(x: number, z: number, lift = 0){view?.moveTo(x, z, lift);},
    enter(pose: CameraPose, mode: FreeMode) {
      const previousKind = view?.vehicleKind ?? defaultVehicle;
      clear(); view = new FreeView(pose,mode,ground,passage);
      // Teleporting ends the ride, but keeps the last chosen vehicle ready for F.
      view.selectVehicle(previousKind);
      surface.focus({preventScroll:true});
    },
    leave() { clear(); view = null; },
    clear,
    update(delta: number) {
      if (!view) return;
      if (blocked()) { clear(); return; }
      step(new Set([...holds.values(), ...[...keys].map(code=>keyActions[code]).filter(Boolean)]),delta);
    },
    dispose() { clear(); view=null; abort.abort(); },
  };
}
