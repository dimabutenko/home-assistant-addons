// The JSON of GET pipeline/api/pipeline (backend/pipeline.go).
export interface ArgData {
  name: string;
  raw: string;
  start: number;
  end: number;
  /** Where the statement begins, with the name. */
  nameStart: number;
  args?: ArgData[];
}

/** What every block has. */
export interface NodeData {
  comment: string;
  commentStart: number;
  line: number;
  start: number;
  end: number;
  raw: string;
  args: ArgData[];
}

export interface StageData extends NodeData {
  type: string;
  stages: StageData[];
  /** The block of a stage.use, the name of a slot or a stage.slot. */
  label?: string;
  /** The own stages of a stage.use. */
  slots?: SlotData[];
}

export interface SlotData extends NodeData {
  name: string;
  stages: StageData[];
}

/** A definition of a reusable block, `blocks/<id>.stages`; `stages` are positions in `source`. */
export interface BlockData {
  name: string;
  hash: string;
  source: string;
  title: string;
  params: { name: string; label: string; required: boolean; switch: boolean }[];
  slots: string[];
  stages: StageData[];
  error?: string;
}

export interface RefData {
  target: string;
  export: string;
  attr: string;
}

export interface ComponentData extends NodeData {
  id: string;
  name: string;
  label: string;
  stages: StageData[];
  refs: RefData[];
  rules: NodeData[];
}

export interface FileData {
  name: string;
  error?: string;
  source: string;
  hash: string;
  components: ComponentData[];
}

export interface PipelineData {
  files: FileData[];
  blocks?: BlockData[];
  stale: boolean;
  editable: boolean;
}
