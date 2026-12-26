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
  stale: boolean;
  editable: boolean;
}
