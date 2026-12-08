import { RolAnalista } from '../../../../../domain/entities/Analista';

// RF-04: lo que ve el administrador de cada cuenta. Puerto aparte de
// AnalistaRepository: es una consulta de solo lectura con la fecha de alta,
// que el agregado Analista no lleva.
export interface AnalistaListado {
  id: string;
  nombre: string;
  correo: string;
  rol: RolAnalista;
  // null: cuenta creada antes de que se guardara la fecha (migración 023).
  creadoEn: Date | null;
}

export interface DirectorioDeAnalistas {
  // busqueda: parte del nombre o del correo, sin distinguir mayúsculas.
  listar(busqueda?: string): Promise<AnalistaListado[]>;
}
