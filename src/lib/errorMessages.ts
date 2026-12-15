import type { ApiError } from './http'

/**
 * Short, plain-language cause shown after "Échec de l’envoi :".
 *
 * @param err - Why the send failed.
 * @returns A short French reason.
 */
export function describeSendError(err: ApiError): string {
  switch (err.kind) {
    case 'network':
      return 'pas de connexion'
    case 'timeout':
      return 'le serveur met trop de temps à répondre'
    case 'rate-limited':
      return 'trop d’envois, patientez quelques secondes'
    case 'unavailable':
      return 'nos serveurs récupèrent, réessayez dans un instant'
    case 'server':
      return 'nos serveurs rencontrent un problème'
    case 'client':
      return err.status === 403 ? 'vous ne pouvez pas écrire dans cette conversation' : 'le message a été refusé'
    default:
      return 'une erreur est survenue'
  }
}
