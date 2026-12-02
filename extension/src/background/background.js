// TODO(Integration): Align TLS status constants with extension/src/utils/constants.js
// TODO(Integration): Replace mock API fetch with native messaging host request ("com.company.tls_agent")

// update with the backend url
// const API_URL = "N/A";

async function checkTLS(url) {
  try {
    // const response = await fetch(`${API_URL}?url=${encodeURIComponent(url)}`);
    // const data = await response.json();

    // for testing
    const data = { status: "compliant" }
    
    return data.status; 
    // expected: "compliant" | "expiring" | "invalid"
  } catch (e) {
    return "invalid";
  }
}

function updateIcon(tabId, status) {
  let iconPath;

  switch (status) {
    case "compliant":
      iconPath = "icons/safe.png";
      break;
    case "expiring":
      iconPath = "icons/warning.png";
      break;
    default:
      iconPath = "icons/risk.png";
  }

  chrome.action.setIcon({
    tabId,
    path: {
      16: iconPath,
      32: iconPath
    }
  });
}

// Trigger when tab is updated
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === "complete" && tab.url) {
    const status = await checkTLS(tab.url);
    updateIcon(tabId, status);
  }
});

// Trigger when user switches tabs
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  if (tab.url) {
    const status = await checkTLS(tab.url);
    updateIcon(tab.id, status);
  }
});