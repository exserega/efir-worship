import { Folder, ListVideo } from 'lucide-react'
import type { MediaPlaylist } from './types'

export function findPlaylist(nodes: MediaPlaylist[], id: string): MediaPlaylist | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findPlaylist(node.children, id)
    if (found) return found
  }
}

export function MediaPlaylistTree({ nodes, selected, onSelect }: {
  nodes: MediaPlaylist[]; selected: string; onSelect: (id: string) => void
}) {
  return <div className="media-playlist-tree">{nodes.map((node) => {
    const button = <button type="button" className="catalog-row" data-media-view={node.id} aria-pressed={node.id === selected}
      title={node.name} onClick={() => onSelect(node.id)}>
      <ListVideo size={14} /><span>{node.name}</span><small>{node.entries.length}</small></button>
    return node.children.length ? <details key={node.id}>
      <summary><Folder size={14} /> {node.name}</summary>
      {node.entries.length > 0 && button}
      <MediaPlaylistTree nodes={node.children} selected={selected} onSelect={onSelect} />
    </details> : <div key={node.id}>{button}</div>
  })}</div>
}
