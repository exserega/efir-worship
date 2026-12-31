import { useMemo } from 'react'
import type { MediaAsset, MediaFit } from '../../media/types'
import type { Slide, State } from '../../protocol'
import { BackdropPicture, useMediaFiles } from '../TileBackdrop'

export interface Hall { file?: MediaAsset; fit?: MediaFit }

// Фон держится до следующей команды. До первой команды песня идёт поверх текущего фона программы.
export function useHall(slides: Slide[], state: State, active: boolean) {
  const files = useMediaFiles(active)
  return useMemo(() => {
    const cue = state.program.media
    let hall: Hall = cue && !cue.clip && cue.asset.kind !== 'audio' ? { file: cue.asset, fit: cue.fit } : {}
    return new Map(slides.map(slide => {
      if (slide.actions?.clear?.includes('media')) hall = {}
      const id = slide.actions?.media
      if (id) hall = { file: files.get(id) }
      return [slide.id, slide.view?.audience === 'slide' ? {} : hall]
    }))
  }, [slides, files, state.program.media])
}

export function HallPicture({ hall }: { hall?: Hall }) {
  return hall && <div className="hall-picture" aria-hidden="true">{hall.file && <BackdropPicture file={hall.file} fit={hall.fit}/>}</div>
}
