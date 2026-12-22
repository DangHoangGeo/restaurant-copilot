import Foundation
import Supabase

/// Why a sign-in failed, in words the person can act on.
enum SignInProblem: String, CaseIterable {
    case wrongCredentials = "auth_error_credentials"
    case noBranch = "auth_error_no_branch"
    case offline = "auth_error_offline"
    case tooManyTries = "auth_error_too_many"
    case emailNotConfirmed = "auth_error_email_not_confirmed"
    case unknown = "auth_error_unknown"

    var messageKey: String { rawValue }

    init(_ error: Error) {
        if let problem = error as? BranchAccessError, problem == .noRestaurantAssociated {
            self = .noBranch
        } else if Self.isConnectionProblem(error) {
            self = .offline
        } else if let code = (error as? AuthError)?.errorCode {
            switch code {
            case .invalidCredentials: self = .wrongCredentials
            case .overRequestRateLimit: self = .tooManyTries
            case .emailNotConfirmed: self = .emailNotConfirmed
            default: self = .unknown
            }
        } else {
            self = .unknown
        }
    }

    /// The saved sign-in is still good; only the connection failed.
    static func isConnectionProblem(_ error: Error) -> Bool {
        guard let error = error as? URLError else { return false }
        return error.code != .userAuthenticationRequired && error.code != .cancelled
    }
}
