// Tipos de la API pública de la web de resultados (backend-difu).
// Se han deducido de los esquemas zod del bundle oficial: todo es opcional por prudencia.

export type Pair = { pro: number; def: number };
export type Num = Pair | number | null | undefined;

export interface RawEnfrentamiento {
  codigo: string;
  cargos?: Num;
  votos?: Num;
  porcentaje?: Num;
  convocatoria?: string;
}

export interface RawParty {
  codigo: string;
  cargos?: Num;
  votos?: Num;
  porcentaje?: Num;
  orden?: number;
  partidosEnfrentamiento?: RawEnfrentamiento[] | null;
}

export interface RawCandidate {
  codigo: string;
  nombre?: string;
  apellido1?: string;
  apellido2?: string;
  votos?: Num;
  porcentaje?: Num;
  partido?: { codigo: string };
  cargo?: unknown;
  orden?: number;
}

export interface RawPrevTotals {
  convocatoria?: string;
  votosBlancos?: Num;
  votosNulos?: Num;
  votosPartidos?: Num;
  votosValidos?: Num;
  mesasEscrutadas?: Num;
  participacion?: Num;
  porcVotosBlancos?: Num;
  porcVotosNulos?: Num;
}

export interface RawEscrutinio {
  fecha?: Num | { pro: string; def: string };
  mesasEscrutadas?: Num;
  porcMesasEscrutadas?: Num;
  participacion?: Num;
  votosValidos?: Num;
  votosBlancos?: Num;
  votosNulos?: Num;
  votosPartidos?: Num;
  porcVotosBlancos?: Num;
  porcVotosNulos?: Num;
  cargos?: number | null;
  partidos?: RawParty[] | null;
  candidaturas?: RawCandidate[] | null;
  escrutinioAnt?: RawPrevTotals[] | null;
}

export interface RawAvance {
  orden: number;
  hora: string;
  participacion?: Num;
  mesas?: Num;
  avancesAnt?: { convocatoria?: string; participacion?: Num }[] | null;
}

export interface RawScope {
  codigo: string;
  nombre: string;
  nivel: number;
  numMesas?: number;
  id?: { scopeId: string; eleccion: number } | null;
  convocatoria?: string;
  escrutinio?: RawEscrutinio | null;
  avances?: { avances?: RawAvance[] | null } | null;
}

export interface ScopeResponse {
  scope: RawScope;
  mapa?: RawScope[] | null;
}

export interface CatalogParty {
  nombre: string;
  siglas: string;
  agrupacion: string;
  color: string;
}

export interface CatalogResponse {
  elecciones: { eleccion: number; convocatoria: Record<string, { partidos: Record<string, CatalogParty> }> }[];
}

export type ChamberId = 'congreso' | 'senado';
