/* Ilustrações padrão dos serviços (public/servicos/*.svg). Usadas quando o serviço não tem foto própria. */
import { serviceImageUrl } from "@/lib/gestao";
import { sitePath } from "@/lib/site-path";
import { serviceArtName } from "@/lib/service-art-rules";

export { serviceArtName };

export function serviceArtUrl(name: string, category = "", segment?: string | null) {
  return sitePath(`/servicos/${serviceArtName(name, category, segment)}.svg`);
}

/** Foto do serviço, se houver; senão a ilustração padrão. */
export function serviceImageSrc(service: { name: string; imagePath?: string | null; category?: string }, category?: string, segment?: string | null) {
  return service.imagePath ? serviceImageUrl(service.imagePath) : serviceArtUrl(service.name, category ?? service.category ?? "", segment);
}
