package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.dto.AuthResponse;
import com.DannyU.auction_engine.dto.LoginRequest;
import com.DannyU.auction_engine.dto.RegisterRequest;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final EmailService emailService;
    private final EmailVerificationService emailVerificationService;
    private final GoogleTokenVerifier googleTokenVerifier;
    private final TwoFactorService twoFactorService;
    private final LoginGuard loginGuard;
    private final AdminAccess adminAccess;

    // Site-wide ceiling on new accounts per hour: the per-IP limit trusts X-Forwarded-For, which a script can invent, and
    // every registration costs a BCrypt hash and, with mail configured, a confirmation email (Brevo's free plan sends
    // ~300 a day and bounces from made-up addresses hurt the sender). Scales with the auth rate limit, so the load test
    // that raises that limit can still register its bots.
    @org.springframework.beans.factory.annotation.Value("${app.rate-limit.auth-per-minute:10}")
    private int authPerMinute;

    // Compared against when the username doesn't exist, so a wrong username takes as long as a wrong password
    // (otherwise the response time tells which usernames exist)
    private static final String DUMMY_HASH = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder().encode("timing-equalizer");

    // Usernames the system uses itself: deleted accounts become sters_<id>, Spring calls visitors anonymousUser
    static boolean reservedUsername(String username) {
        String name = username.toLowerCase(java.util.Locale.ROOT);
        return name.startsWith("sters_") || name.equals("anonymoususer") || name.startsWith("demo_");
    }

    public record RegisterResponse(String mesaj, boolean verificationRequired) {
    }

    public RegisterResponse register(RegisterRequest request) {
        // An admin name is refused too: the role comes with the name (AdminAccess), so the owner registers first
        // and lists the name afterwards
        if (reservedUsername(request.getUsername()) || adminAccess.isAdminName(request.getUsername())) {
            throw new IllegalArgumentException("Acest username nu poate fi folosit. Alege altul.");
        }
        // Case-insensitive: "Ana" next to "ana" would be an easy impersonation
        if (userRepository.existsByUsernameIgnoreCase(request.getUsername())) {
            throw new IllegalArgumentException("Acest username este deja folosit!");
        }
        if (userRepository.existsByEmailIgnoreCase(request.getEmail().trim())) {
            throw new IllegalArgumentException("Acest email este deja inregistrat!");
        }
        if (userRepository.countByCreatedAtAfterAndEmailNotLike(java.time.LocalDateTime.now().minusHours(1), "%@demo.licitatii.live") >= (long) authPerMinute * 6) {
            throw new LoginGuard.TooManyAttemptsException("Sunt foarte multe conturi noi in ultima ora. Incearca din nou putin mai tarziu.");
        }

        User user = new User();
        user.setUsername(request.getUsername());
        user.setEmail(request.getEmail());
        user.setPassword(passwordEncoder.encode(request.getPassword()));
        com.DannyU.auction_engine.entity.Markets.Market market = com.DannyU.auction_engine.entity.Markets.of(request.getCountry());
        user.setCountry(market.code());
        user.setLanguage(request.getLanguage() != null && com.DannyU.auction_engine.entity.Markets.LANGUAGES.contains(request.getLanguage()) ? request.getLanguage() : market.language());
        // With email configured, the account works only after the confirmation link is opened
        user.setEmailVerified(!emailService.isConfigured());

        userRepository.save(user);
        if (!user.isEmailVerified()) {
            emailVerificationService.sendLink(user);
            return new RegisterResponse("Cont creat! Ti-am trimis un email ca sa confirmi adresa.", true);
        }
        return new RegisterResponse("Cont creat cu succes pentru utilizatorul: " + user.getUsername(), false);
    }

    // The login field takes the username or the account's email address
    public AuthResponse login(LoginRequest request) {
        String login = request.getUsername().trim();
        User user = (login.contains("@") ? userRepository.findByEmailIgnoreCase(login) : userRepository.findByUsername(login)).orElse(null);
        // the failure counter follows the account (or what was typed, when there is no such account)
        String key = user != null ? user.getUsername() : login.toLowerCase();
        loginGuard.checkPassword(key);
        boolean matches = passwordEncoder.matches(request.getPassword(), user == null ? DUMMY_HASH : user.getPassword());
        if (user == null || !matches) {
            loginGuard.passwordFailed(key);
            throw new IllegalArgumentException("Username, email sau parola incorecta!");
        }
        loginGuard.passwordSucceeded(key);
        return afterFirstFactor(user);
    }

    // The first factor was right (password or a code sent by email): a token, or the two-factor step when it is on
    public AuthResponse afterFirstFactor(User user) {
        checkCanLogIn(user);
        if (user.isTwoFactorEnabled()) {
            return new AuthResponse(null, true, jwtService.generateTwoFactorTicket(user.getUsername()));
        }
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getPassword()));
    }

    // Second login step: the ticket from the password step plus a code from the app (or a backup code)
    public AuthResponse loginSecondStep(String ticket, String code) {
        User user = userRepository.findByUsername(jwtService.usernameFromTwoFactorTicket(ticket))
                .orElseThrow(() -> new IllegalArgumentException("Utilizatorul nu a fost gasit!"));
        checkCanLogIn(user);
        loginGuard.checkCode(user.getUsername());
        if (!user.isTwoFactorEnabled() || !twoFactorService.checkLoginCode(user, code)) {
            loginGuard.codeFailed(user.getUsername());
            throw new IllegalArgumentException("Codul nu este corect!");
        }
        loginGuard.codeSucceeded(user.getUsername());
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getPassword()));
    }

    // "Sign in with Google": an existing account with the same email logs in, otherwise one is created
    public AuthResponse loginWithGoogle(String credential) {
        if (!googleTokenVerifier.isEnabled()) {
            throw new IllegalArgumentException("Autentificarea cu Google nu este configurata!");
        }
        GoogleTokenVerifier.GoogleProfile profile = googleTokenVerifier.verify(credential);
        User user = userRepository.findByEmailIgnoreCase(profile.email()).orElseGet(() -> {
            User created = new User();
            created.setUsername(uniqueUsername(profile.email()));
            created.setEmail(profile.email());
            created.setPassword(passwordEncoder.encode(java.util.UUID.randomUUID().toString()));
            return userRepository.save(created);
        });
        // Google has already checked the address
        confirmEmailOwner(user);
        checkCanLogIn(user);
        userRepository.save(user);
        // Google stands in for the password only: with two-factor authentication on, the code is still asked for
        return afterFirstFactor(user);
    }

    // The owner of the address just proved it (Google, or a code that reached the inbox). An account nobody had
    // confirmed may have been opened by someone else with this address and a password they know, waiting for the
    // owner to sign in this way: that password stops working (forgot-password sets a new one)
    public void confirmEmailOwner(User user) {
        if (!user.isEmailVerified()) {
            user.setPassword(passwordEncoder.encode(java.util.UUID.randomUUID().toString()));
            user.setEmailVerified(true);
        }
    }

    // A login proven another way (passkey): the same account checks, then a token
    public AuthResponse issueToken(User user) {
        checkCanLogIn(user);
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getPassword()));
    }

    private void checkCanLogIn(User user) {
        if (user.isBlocked()) {
            throw new IllegalArgumentException("Contul tau a fost blocat de un administrator! Poti contesta decizia mai jos.");
        }
        if (!user.isEmailVerified()) {
            throw new IllegalArgumentException("Confirma adresa de email inainte sa intri in cont (cauta emailul de la noi, verifica si Spam)!");
        }
    }

    // Username from the email address (letters, digits, _), with a numeric suffix if it is taken
    private String uniqueUsername(String email) {
        String base = email.substring(0, email.indexOf('@')).toLowerCase().replaceAll("[^a-z0-9_]", "");
        if (base.length() < 3) base = (base + "user").substring(0, Math.max(3, base.length()));
        base = base.length() > 40 ? base.substring(0, 40) : base;
        if (reservedUsername(base) || adminAccess.isAdminName(base)) {
            base = "u" + base;
        }
        String candidate = base;
        while (userRepository.existsByUsernameIgnoreCase(candidate) || adminAccess.isAdminName(candidate)) {
            candidate = base + "_" + (1000 + new java.security.SecureRandom().nextInt(9000));
        }
        return candidate;
    }
}
