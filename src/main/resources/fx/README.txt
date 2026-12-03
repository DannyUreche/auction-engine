certsign-root-ca-g2.pem: certSIGN ROOT CA G2 (CERTSIGN SA, Romania), the root of curs.bnr.ro's certificate.
It is in Mozilla's root store but not in the JDK's cacerts, so ExchangeRateService trusts it in addition to
the default roots, for the BNR call only. SHA-256 fingerprint:
65:7C:FE:2F:A7:3F:AA:38:46:25:71:F3:32:A2:36:3A:46:FC:E7:02:09:51:71:07:02:CD:FB:B6:EE:DA:33:05 (valid until 2042-02-06).
