/**
 * Version history as a tree, stored inside one task.
 *
 * Every editing session writes a new node whose parent is whatever node was
 * checked out. Because the user may check out an older node and edit from there,
 * the history is a tree, not a list: a node with more than one child is a fork
 * point, and the "single timeline" the UI shows is the path from the root to the
 * node currently selected.
 *
 * This module is pure: it never touches the filesystem. The service owns the
 * snapshot files and the working copy.
 */

/** A fresh, empty history for a task with no template yet. */
export function emptyHistory() {
  return { rootId: null, selectedId: null, nodes: {} }
}

/**
 * Insert one node.
 * @param {object} history
 * @param {{ id: string, parentId?: string|null, kind: string, at: string, summary?: string,
 *           changes?: string[], notes?: string[], files?: any[], preview?: any, meta?: any }} input
 */
export function addNode(history, input) {
  const node = {
    id: input.id,
    parentId: input.parentId ?? null,
    kind: input.kind,
    at: input.at,
    summary: input.summary ?? '',
    changes: Array.isArray(input.changes) ? input.changes : [],
    notes: Array.isArray(input.notes) ? input.notes : [],
    files: Array.isArray(input.files) ? input.files : [],
    preview: input.preview ?? { kind: 'none', blocks: [], text: '' },
    meta: input.meta ?? {},
    children: [],
  }
  history.nodes[node.id] = node
  if (node.parentId === null) {
    if (history.rootId === null || history.rootId === undefined) history.rootId = node.id
  } else {
    const parent = history.nodes[node.parentId]
    if (parent === undefined) throw new Error(`父节点不存在：${node.parentId}`)
    if (!Array.isArray(parent.children)) parent.children = []
    parent.children.push(node.id)
  }
  history.selectedId = node.id
  return node
}

export function nodeOf(history, nodeId) {
  return history.nodes[nodeId] ?? null
}

export function childrenOf(history, nodeId) {
  const node = history.nodes[nodeId]
  return node === undefined ? [] : (node.children ?? []).map(id => history.nodes[id]).filter(Boolean)
}

export function isFork(history, nodeId) {
  return (history.nodes[nodeId]?.children ?? []).length > 1
}

/** Root → node, inclusive. Empty when the node is unknown. */
export function pathTo(history, nodeId) {
  const path = []
  let cursor = nodeId
  const guard = new Set()
  while (typeof cursor === 'string' && cursor !== '' && history.nodes[cursor] !== undefined) {
    if (guard.has(cursor)) break
    guard.add(cursor)
    path.unshift(history.nodes[cursor])
    cursor = history.nodes[cursor].parentId
  }
  return path
}

/** The newest leaf reachable from a node (following the most recently created child). */
export function branchLeaf(history, nodeId) {
  let cursor = nodeId
  const guard = new Set()
  while (history.nodes[cursor] !== undefined && !guard.has(cursor)) {
    guard.add(cursor)
    const children = history.nodes[cursor].children ?? []
    if (children.length === 0) return cursor
    // Children are appended in creation order, so the last one is the newest line.
    cursor = children[children.length - 1]
  }
  return nodeId
}

/** Number of nodes in the subtree rooted at a node, including itself. */
export function subtreeSize(history, nodeId) {
  let total = 0
  const stack = [nodeId]
  const guard = new Set()
  while (stack.length > 0) {
    const current = stack.pop()
    if (current === undefined || guard.has(current) || history.nodes[current] === undefined) continue
    guard.add(current)
    total += 1
    for (const child of history.nodes[current].children ?? []) stack.push(child)
  }
  return total
}

/** True when `ancestorId` is on the root→node path (the node itself counts). */
export function isAncestor(history, ancestorId, nodeId) {
  if (typeof ancestorId !== 'string' || ancestorId === '') return false
  return pathTo(history, nodeId).some(node => node.id === ancestorId)
}

/**
 * The tip of the line a node belongs to: follow the preferred child at every
 * fork, falling back to the newest child.
 */
export function tipOf(history, nodeId) {
  const preferred = history.preferred ?? {}
  let cursor = nodeId
  const guard = new Set()
  while (history.nodes[cursor] !== undefined && !guard.has(cursor)) {
    guard.add(cursor)
    const children = history.nodes[cursor].children ?? []
    if (children.length === 0) return cursor
    const chosen = preferred[cursor]
    cursor = chosen !== undefined && children.includes(chosen) ? chosen : children[children.length - 1]
  }
  return nodeId
}

/**
 * Fork points on the path to a node, each with the branch choices available.
 * `activeChild` is the child the path actually takes.
 */
export function forksOnPath(history, nodeId) {
  const path = pathTo(history, nodeId)
  const forks = []
  for (let index = 0; index < path.length - 1; index += 1) {
    const node = path[index]
    const children = node.children ?? []
    if (children.length < 2) continue
    const nextId = path[index + 1].id
    forks.push({
      id: node.id,
      depth: index,
      children: children.map(childId => {
        const child = history.nodes[childId]
        const leafId = branchLeaf(history, childId)
        const leaf = history.nodes[leafId]
        return {
          id: childId,
          active: childId === nextId,
          nodes: subtreeSize(history, childId),
          leafId,
          sequence: leaf?.meta?.sequence ?? child?.meta?.sequence ?? 0,
          summary: leaf?.summary ?? child?.summary ?? '',
          at: leaf?.at ?? child?.at ?? '',
          kind: child?.kind ?? '',
          // The newest node of this branch carries the material set it was
          // filled with, which is what makes the two branches differ.
          materials: leaf?.meta?.materials ?? child?.meta?.materials ?? null,
          leafSummary: leaf?.summary ?? '',
        }
      }),
    })
  }
  return forks
}

/** Compact node list for the client, ordered by creation time. */
export function nodeSummaries(history) {
  return Object.values(history.nodes)
    .sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map(node => ({
      id: node.id,
      parentId: node.parentId,
      sequence: node.meta?.sequence ?? 0,
      kind: node.kind,
      at: node.at,
      summary: node.summary,
      changes: node.changes ?? [],
      notes: node.notes ?? [],
      files: (node.files ?? []).map(file => ({
        id: file.id,
        format: file.format,
        name: file.name,
        size: file.size,
        primary: file.primary === true,
      })),
      marksCount: Array.isArray(node.meta?.marks) ? node.meta.marks.length : 0,
      childCount: (node.children ?? []).length,
      isFork: (node.children ?? []).length > 1,
      branchSummary: node.meta?.branchSummary ?? '',
    }))
}

/**
 * The view the render pane and the timeline need: the visible path, the fork
 * points on it, and the selected node.
 */
export function timelineView(history) {
  const selectedId = history.selectedId ?? history.rootId
  // Browsing an older version must not hide the newer ones: the visible line
  // runs to the tip of the current branch, and the selection only marks which
  // node the render pane shows.
  const tipId = history.tipId ?? tipOf(history, selectedId)
  const path = pathTo(history, tipId)
  return {
    rootId: history.rootId,
    selectedId,
    tipId,
    path: path.map(node => node.id),
    forks: forksOnPath(history, tipId),
    nodes: nodeSummaries(history),
  }
}

/** Record which child to follow at a fork, so a branch choice sticks. */
export function chooseBranch(history, forkId, childId) {
  const node = history.nodes[forkId]
  if (node === undefined) throw new Error('分叉点不存在')
  if (!(node.children ?? []).includes(childId)) throw new Error('这个分支不属于该分叉点')
  history.preferred = history.preferred ?? {}
  history.preferred[forkId] = childId
}

/** Deepest leaf of the branch that `nodeId` belongs to, used to label a branch. */
export function branchLabel(history, nodeId) {
  const leafId = branchLeaf(history, nodeId)
  const leaf = history.nodes[leafId]
  return { leafId, summary: leaf?.summary ?? '', at: leaf?.at ?? '' }
}
