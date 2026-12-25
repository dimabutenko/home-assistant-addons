// The JSON of GET pipeline/api/pipeline (backend/pipeline.go).
export interface ArgData {
  name: string;
  raw: string;
  start: number;
  end: number;
  args?: ArgData[];
}

export interface StageData {
  type: string;
  comment: string;
  commentStart: number;
  line: number;
  start: number;
  end: number;
  raw: string;
  args: ArgData[];
  stages: StageData[];
}

export interface RefData {
  target: string;
  export: string;
  attr: string;
}

export interface ComponentData {
  id: string;
  name: string;
  label: string;
  comment: string;
  commentStart: number;
  line: number;
  start: number;
  end: number;
  raw: string;
  stages: StageData[];
  refs: RefData[];
  rules: number;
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
