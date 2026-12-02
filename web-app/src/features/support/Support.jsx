/**
 * @file Support.jsx
 * @description Support page that gives information about features in the 
 * extension and web dashboard.
 * Features:
 * - Small description about the project and tools
 * - FAQ section to troubleshoot common issues
 */
import { useState } from 'react';
import './Support.css';

const Support = () => {
  const about = "WiseAccess is an enterprise compliance dashboard \
                            for monitoring TLS certificate health across your \
                            organisation. It works alongside a browser extension \
                            that scans visited sites in real time, pushing certificate \
                            data such as expiry dates, TLS versions, issuer details, and \
                            compliance status, to the dashboard for centralised visibility.\
                            Administrators can review recent scans, track compliant and \
                            at-risk certificates, manage enrolled devices, and configure \
                            compliance policies to match their organisation's security \
                            requirements.";
  const faqs = [
    {
      q: "What do the compliance statuses mean?",
      a: "Compliant means the certificate is valid, matches the domain, and is not expiring soon. Warning means the certificate is valid but approaching expiration. Non-compliant means the certificate is expired, self-signed, has an invalid hostname, or uses a deprecated hashing algorithm."
    },
    {
      q: "How do I enrol a new device?",
      a: "Generate an enrolment token from the Devices page. Copy this token and place it in the user_config.json file inside the native host agent directory on the new device. When the agent next connects, it will exchange this token for an API key."
    },
    {
      q: "How do I change the expiry warning thresholds?",
      a: "Navigate to the Settings page. You can adjust the number of days for Warning, Severe, and Urgent expiration thresholds. The sensor will automatically apply these thresholds to incoming certificate scans."
    },
    {
      q: "Can I remove a device that is no longer in use?",
      a: "Yes. On the Devices page, locate the device you want to remove and click the delete icon. If the device is still active, you should also uninstall the native agent from the local machine."
    },
    {
      q: "What are monitored domains?",
      a: "Monitored domains are specific hostnames or wildcards (e.g., *.example.com) defined in the Settings page. The browser extension will only extract and evaluate certificates for domains that match this list, protecting employee privacy on non-work sites."
    }
  ];

  const [openIndex, setOpenIndex] = useState(null);
  const toggle = (i) => setOpenIndex(openIndex === i ? null : i);

  return (
    <div className="about-page">
      <div className="about-layout">

        <section className="about-faq">
          <h2 className="about-faq-heading">Frequently Asked Questions</h2>
          <div className="faq-list">
            {faqs.map((faq, i) => (
              <div
                key={i}
                className={`faq-item${openIndex === i ? ' faq-item--open' : ''}`}
              >
                <button
                  className="faq-question"
                  onClick={() => toggle(i)}
                  aria-expanded={openIndex === i}
                >
                  <span>{faq.q}</span>
                  <span className="faq-icon" aria-hidden="true">
                    {openIndex === i ? '-' : '+'}
                  </span>
                </button>
                <div className="faq-answer-wrapper">
                  <p className="faq-answer">{faq.a}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="about-description-card">
          <h1 className="about-title">About WiseAccess</h1>
          <p className="about-body">{about}</p>
        </section>

      </div>
    </div>
  );
}

export default Support

