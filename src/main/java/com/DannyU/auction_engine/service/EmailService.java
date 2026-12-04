package com.DannyU.auction_engine.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.MailParseException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;

// Sends emails through SMTP, each as HTML (EmailLetter's design) with a plain-text alternative. Without MAIL_HOST
// the email is only logged - the app works the same (locally and in tests).
@Slf4j
@Service
public class EmailService {

    private final ObjectProvider<JavaMailSender> mailSender;
    private final String from;
    private final String baseUrl;
    private final boolean configured;

    public EmailService(ObjectProvider<JavaMailSender> mailSender,
                        @Value("${spring.mail.host:}") String host,
                        @Value("${app.mail.from}") String from,
                        @Value("${app.base-url}") String baseUrl) {
        this.mailSender = mailSender;
        this.configured = !host.isBlank();
        this.from = from;
        this.baseUrl = baseUrl;
    }

    // Is an SMTP server configured? (if not, emails are only logged)
    public boolean isConfigured() {
        return configured;
    }

    public String link(String path) {
        return baseUrl + path;
    }

    // Sender address shown in the admin panel
    public String from() {
        return from;
    }

    // Sends right away and reports failures (unlike send); used by the admin "test email" button
    public void sendOrThrow(String to, String subject, EmailLetter letter) {
        JavaMailSender sender = configured ? mailSender.getIfAvailable() : null;
        if (sender == null) {
            throw new IllegalArgumentException("Emailul nu este configurat: seteaza MAIL_HOST, MAIL_USERNAME, MAIL_PASSWORD si MAIL_FROM in Render.");
        }
        try {
            sender.send(message(sender, to, subject, letter));
        } catch (RuntimeException e) {
            log.warn("Test email to {} failed", to, e);
            throw new IllegalArgumentException("Serverul de email a refuzat mesajul: " + e.getMessage());
        }
    }

    public void send(String to, String subject, EmailLetter letter) {
        JavaMailSender sender = configured ? mailSender.getIfAvailable() : null;
        if (sender == null) {
            log.info("[EMAIL - neconfigurat] Catre {}: {}\n{}", to, subject, letter.text());
            return;
        }
        try {
            sender.send(message(sender, to, subject, letter));
        } catch (RuntimeException e) {
            // an email that can't be sent must not break the auction
            log.warn("Emailul catre {} nu a putut fi trimis: {}", to, e.getMessage());
        }
    }

    // multipart/alternative: clients that can't show HTML show the text
    private MimeMessage message(JavaMailSender sender, String to, String subject, EmailLetter letter) {
        MimeMessage message = sender.createMimeMessage();
        try {
            MimeMessageHelper helper = new MimeMessageHelper(message, true, "UTF-8");
            helper.setFrom(from);
            helper.setTo(to);
            helper.setSubject(subject);
            helper.setText(letter.text(), letter.html(baseUrl));
        } catch (MessagingException e) {
            throw new MailParseException(e);
        }
        return message;
    }
}
