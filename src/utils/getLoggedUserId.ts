import type { User } from '../types/user'

/**
 * Default way to use a logged user
 * Feel free to update the user ID for your tests
 * or enhance it with better data source, or better user management
 * The brief hard-codes the logged user; this is the single place that would read a real session.
 *
 * @returns The id of the logged user.
 */
export const getLoggedUserId = ():User['id'] => 1

