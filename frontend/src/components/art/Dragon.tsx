// Pixel dragon from the supplied sprite sheet, cut into separate transparent
// poses (src/assets/dragon). The pose follows what is happening in the run.
import type { ExecutionDetail } from '../../types'
import hero from '../../assets/dragon/hero.webp'
import sit from '../../assets/dragon/sit.webp'
import stand from '../../assets/dragon/stand.webp'
import fly from '../../assets/dragon/fly.webp'
import fire from '../../assets/dragon/fire.webp'
import alert from '../../assets/dragon/alert.webp'
import roar from '../../assets/dragon/roar.webp'
import sleep from '../../assets/dragon/sleep.webp'
import back from '../../assets/dragon/back.webp'
import faceCalm from '../../assets/dragon/face-calm.webp'
import faceHappy from '../../assets/dragon/face-happy.webp'
import faceAngry from '../../assets/dragon/face-angry.webp'
import faceShock from '../../assets/dragon/face-shock.webp'
import faceConfused from '../../assets/dragon/face-confused.webp'
import faceSad from '../../assets/dragon/face-sad.webp'

const POSES = { hero, sit, stand, fly, fire, alert, roar, sleep, back } as const
const FACES = { calm: faceCalm, happy: faceHappy, angry: faceAngry, shock: faceShock, confused: faceConfused, sad: faceSad } as const
export type DragonPose = keyof typeof POSES
export type DragonFace = keyof typeof FACES

const LABEL: Record<DragonPose, string> = {
  hero: 'Dragon standing proud on a rock', sit: 'Dragon sitting', stand: 'Dragon ready', fly: 'Dragon flying',
  fire: 'Dragon breathing fire', alert: 'Dragon on alert', roar: 'Dragon roaring', sleep: 'Dragon asleep', back: 'Dragon looking away',
}

export function Dragon({ pose = 'sit', height = 200, className = '' }: { pose?: DragonPose; height?: number; className?: string }) {
  return (
    <img key={pose} src={POSES[pose]} alt={LABEL[pose]} draggable={false} style={{ height, imageRendering: 'pixelated' }}
      className={`pop-in w-auto select-none drop-shadow-[0_6px_14px_rgba(232,48,31,.35)] ${className}`} />
  )
}

export function DragonEmote({ face = 'calm', size = 56, className = '' }: { face?: DragonFace; size?: number; className?: string }) {
  return <img key={face} src={FACES[face]} alt={`Dragon looks ${face}`} draggable={false} style={{ height: size, imageRendering: 'pixelated' }} className={`pop-in w-auto select-none ${className}`} />
}

/** Pick the dragon's pose from the live run. */
export function dragonPose(live: ExecutionDetail | null, isActive: boolean): DragonPose {
  const ex = live?.execution
  if (!ex) return 'sleep'
  if (!isActive) return ex.status === 'COMPLETED' ? 'hero' : 'sleep'
  if (ex.status === 'PAUSED' || ex.manual_verification_required) return 'alert'
  if (ex.status === 'WAITING_RECONNECT') return 'back'
  const sim = live?.simulator
  if (sim && sim.display_state !== sim.state) return 'roar'          // something odd on screen: recovering
  if (sim?.state === 'BATTLE_ACTIVE') return 'fire'
  if (sim?.state === 'SEARCHING' || sim?.state === 'MATCH_FOUND') return 'fly'
  return 'stand'
}

/** Matching face for small badges. */
export function dragonFace(pose: DragonPose): DragonFace {
  return ({ hero: 'happy', sit: 'calm', stand: 'calm', fly: 'calm', fire: 'angry', alert: 'shock', roar: 'angry', sleep: 'calm', back: 'confused' } as const)[pose]
}
