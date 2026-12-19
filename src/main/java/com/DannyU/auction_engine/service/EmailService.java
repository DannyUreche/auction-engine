package com.DannyU.auction_engine.service;

import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import jakarta.mail.MessagingException;
import jakarta.mail.internet.MimeMessage;
import org.springframework.mail.MailParseException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

// Sends emails through SMTP, each as HTML (EmailLetter's design) with a plain-text alternative. Without MAIL_HOST
// the email is only logged - the app works the same (locally and in tests).
@Slf4j
@Service
public class EmailService {

    private final ObjectProvider<JavaMailSender> mailSender;
    private final String from;
    private final String baseUrl;
    private final boolean configured;
    private final boolean inBackground;
    // The thread of sendAfterCommit, one email at a time; past 500 waiting a new one is dropped (and logged)
    private final ThreadPoolExecutor mailThread = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
            new LinkedBlockingQueue<>(500), runnable -> {
                Thread thread = new Thread(runnable, "mail-sender");
                thread.setDaemon(true);
                return thread;
            }, (runnable, executor) -> log.warn("Prea multe emailuri in asteptare: unul nu a fost trimis"));

    public EmailService(ObjectProvider<JavaMailSender> mailSender,
                        @Value("${spring.mail.host:}") String host,
                        @Value("${app.mail.from}") String from,
                        @Value("${app.base-url}") String baseUrl,
                        @Value("${app.mail.background:true}") boolean inBackground) {
        this.mailSender = mailSender;
        this.configured = !host.isBlank();
        this.from = from;
        this.baseUrl = baseUrl;
        this.inBackground = inBackground;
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

    // For the emails of the public account forms (password reset, login code, confirmation link): sent once the
    // transaction commits (the link or code inside exists by then), on the mail thread. The request neither waits for
    // the mail server nor holds its database connection meanwhile, and a form that answers the same whether an
    // account exists no longer answers slower when it does (which told anyone which addresses have an account).
    // Tests send at once (app.mail.background=false), so they can read the email right after the request.
    public void sendAfterCommit(String to, String subject, EmailLetter letter) {
        if (!inBackground) {
            send(to, subject, letter);
            return;
        }
        Runnable queue = () -> mailThread.execute(() -> send(to, subject, letter));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    queue.run();
                }
            });
        } else {
            queue.run();
        }
    }

    @PreDestroy
    void stopMailThread() {
        mailThread.shutdown();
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
