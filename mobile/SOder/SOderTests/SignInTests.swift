import XCTest
import Supabase
@testable import SOder

final class SignInTests: XCTestCase {
    private func apiError(_ code: ErrorCode) -> AuthError {
        .api(message: "raw server text", errorCode: code, underlyingData: Data(), underlyingResponse: HTTPURLResponse(url: URL(string: "http://localhost")!, statusCode: 400, httpVersion: nil, headerFields: nil)!)
    }

    func testEachFailureTellsThePersonWhatToDo() {
        XCTAssertEqual(SignInProblem(apiError(.invalidCredentials)), .wrongCredentials)
        XCTAssertEqual(SignInProblem(apiError(.overRequestRateLimit)), .tooManyTries)
        XCTAssertEqual(SignInProblem(apiError(.emailNotConfirmed)), .emailNotConfirmed)
        XCTAssertEqual(SignInProblem(apiError(.unexpectedFailure)), .unknown)
        XCTAssertEqual(SignInProblem(BranchAccessError.noRestaurantAssociated), .noBranch)
        XCTAssertEqual(SignInProblem(URLError(.notConnectedToInternet)), .offline)
        XCTAssertEqual(SignInProblem(URLError(.timedOut)), .offline)
    }

    func testOnlyConnectionProblemsKeepTheSavedSignIn() {
        XCTAssertTrue(SignInProblem.isConnectionProblem(URLError(.cannotConnectToHost)))
        XCTAssertFalse(SignInProblem.isConnectionProblem(URLError(.userAuthenticationRequired)))
        XCTAssertFalse(SignInProblem.isConnectionProblem(apiError(.sessionExpired)))
        XCTAssertFalse(SignInProblem.isConnectionProblem(BranchAccessError.noRestaurantAssociated))
    }

    func testSignInTextExistsInEveryLanguage() throws {
        let keys = SignInProblem.allCases.map(\.messageKey) + [
            "app_name", "login_title", "login_subtitle", "sign_in", "signing_in", "login_forgot_password",
            "login_show_password", "login_hide_password", "email", "password", "language_selector",
            "branch_picker_title", "branch_picker_subtitle", "branch_picker_open_hint", "branch_picker_sign_out",
            "auth_checking", "auth_retry", "auth_offline_title", "auth_offline_body", "privacy_policy", "terms_of_service"
        ]
        for language in ["vi", "ja", "en"] {
            let path = try XCTUnwrap(Bundle.main.path(forResource: language, ofType: "lproj"))
            let bundle = try XCTUnwrap(Bundle(path: path))
            for key in keys {
                XCTAssertNotEqual(bundle.localizedString(forKey: key, value: nil, table: nil), key, "\(language): \(key)")
            }
        }
    }
}
