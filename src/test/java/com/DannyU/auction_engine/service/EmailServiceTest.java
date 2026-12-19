package com.DannyU.auction_engine.service;

import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

// The account forms answer the same whether an address has an account: their email must not make the answer slower,
// so it leaves after the commit, on the mail thread
class EmailServiceTest {

    @Test
    void accountEmailsLeaveAfterTheCommitOnTheMailThread() throws Exception {
        JavaMailSender sender = mock(JavaMailSender.class);
        when(sender.createMimeMessage()).thenAnswer(invocation -> new MimeMessage((Session) null));
        CountDownLatch sent = new CountDownLatch(1);
        AtomicReference<String> thread = new AtomicReference<>();
        doAnswer(invocation -> {
            thread.set(Thread.currentThread().getName());
            sent.countDown();
            return null;
        }).when(sender).send(any(MimeMessage.class));
        @SuppressWarnings("unchecked")
        ObjectProvider<JavaMailSender> provider = mock(ObjectProvider.class);
        when(provider.getIfAvailable()).thenReturn(sender);
        EmailService service = new EmailService(provider, "smtp.test", "Licitatii.live <no-reply@test.ro>", "http://localhost", true);

        TransactionSynchronizationManager.initSynchronization();
        try {
            service.sendAfterCommit("ana@test.ro", "Resetarea parolei", EmailLetter.to("ana").title("Alege o parola noua"));
            // the request goes on without waiting, and nothing leaves before the commit
            assertFalse(sent.await(300, TimeUnit.MILLISECONDS));
            TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
        } finally {
            TransactionSynchronizationManager.clearSynchronization();
        }
        assertTrue(sent.await(10, TimeUnit.SECONDS));
        assertEquals("mail-sender", thread.get());
    }
}
