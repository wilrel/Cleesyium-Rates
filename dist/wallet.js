(() => {
  "use strict";

  const button = document.querySelector("#wallet-button");
  const network = document.querySelector("#wallet-network");
  const dialog = document.querySelector("#wallet-dialog");
  const title = document.querySelector("#wallet-title");
  const description = document.querySelector("#wallet-description");
  const options = document.querySelector("#wallet-options");
  const details = document.querySelector("#wallet-details");
  const addressText = document.querySelector("#wallet-address");
  const chainText = document.querySelector("#wallet-chain");
  const message = document.querySelector("#wallet-message");
  const copy = document.querySelector("#wallet-copy");
  const disconnect = document.querySelector("#wallet-disconnect");

  const wallets = new Map();
  const chainNames = new Map([
    [1n, "Ethereum"], [10n, "Optimism"], [56n, "BNB Smart Chain"],
    [137n, "Polygon"], [8453n, "Base"], [42161n, "Arbitrum One"], [43114n, "Avalanche"],
  ]);

  let connection = null;
  let pending = false;
  let requestId = 0;
  let publishedAddress = null;

  function readAddress(accounts) {
    const address = Array.isArray(accounts) ? accounts[0] : null;
    return typeof address === "string" && /^0x[a-f0-9]{40}$/i.test(address) ? address : null;
  }

  function nameChain(id) {
    if (typeof id !== "string" || !/^0x[a-f0-9]{1,64}$/i.test(id)) return "Network unavailable";
    const chain = BigInt(id);
    return chainNames.get(chain) ?? `Chain ${chain}`;
  }

  function renderWallets() {
    const choices = [...wallets.entries()];
    const injected = window.ethereum;
    const legacy = Array.isArray(injected?.providers) ? injected.providers : [injected];
    const known = new Set(wallets.keys());
    for (const provider of legacy) {
      if (typeof provider?.request !== "function" || known.has(provider)) continue;
      known.add(provider);
      choices.push([provider, legacy.length > 1 ? `Browser wallet ${choices.length + 1}` : "Browser wallet"]);
    }

    if (choices.length === 0) {
      const help = document.createElement("p");
      help.className = "wallet-help";
      help.textContent = "Open this page in a wallet browser or install a wallet extension, then try again.";
      options.replaceChildren(help);
      return;
    }

    options.replaceChildren(...choices.map(([provider, name]) => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.className = "wallet-option";
      choice.textContent = name;
      choice.disabled = pending;
      choice.addEventListener("click", () => connectWallet(provider, name));
      return choice;
    }));
  }

  function render() {
    button.toggleAttribute("data-connected", !!connection);
    button.textContent = connection ? `${connection.address.slice(0, 6)}…${connection.address.slice(-4)}` : "Connect wallet";
    button.setAttribute("aria-label", connection ? "Manage connected wallet" : "Connect wallet");
    network.hidden = !connection;
    network.textContent = connection ? nameChain(connection.chainId) : "";
    title.textContent = connection ? connection.name : "Connect wallet";
    description.textContent = connection
      ? "Cleesyium uses this public address to read your Hyperliquid positions."
      : "Share your public address and active network to look up your Hyperliquid positions.";
    details.hidden = !connection;
    options.hidden = !!connection;
    addressText.textContent = connection?.address ?? "";
    chainText.textContent = connection ? nameChain(connection.chainId) : "";
    const address = connection?.address ?? null;
    if (address !== publishedAddress) {
      publishedAddress = address;
      window.dispatchEvent(new CustomEvent("cleesyium:wallet", { detail: { address } }));
    }
    if (dialog.open && !connection) renderWallets();
  }

  function clearConnection(notice) {
    if (connection) {
      const { provider, listeners } = connection;
      connection = null;
      for (const [event, listener] of Object.entries(listeners)) provider.removeListener?.(event, listener);
    }
    render();
    message.textContent = notice;
  }

  async function connectWallet(provider, name) {
    if (pending || connection) return;
    pending = true;
    const attempt = ++requestId;
    message.textContent = "Approve the connection in your wallet.";
    renderWallets();
    try {
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      if (attempt !== requestId) return;
      const address = readAddress(accounts);
      if (!address) {
        message.textContent = "No account was shared. Choose an account in your wallet and try again.";
        return;
      }
      const chainId = await provider.request({ method: "eth_chainId" }).catch(() => null);
      if (attempt !== requestId) return;
      const linked = { provider, name, address, chainId, listeners: {} };
      linked.listeners = {
        accountsChanged(next) {
          if (connection !== linked) return;
          const account = readAddress(next);
          if (!account) {
            clearConnection("Your wallet stopped sharing an account.");
            return;
          }
          linked.address = account;
          render();
        },
        chainChanged(next) {
          if (connection !== linked) return;
          linked.chainId = next;
          render();
        },
        disconnect() {
          if (connection === linked) clearConnection("The wallet disconnected.");
        },
      };
      connection = linked;
      for (const [event, listener] of Object.entries(linked.listeners)) provider.on?.(event, listener);
      message.textContent = "Wallet connected.";
    } catch (error) {
      if (attempt !== requestId) return;
      if (connection?.provider === provider) clearConnection("");
      message.textContent = error?.code === 4001
        ? "Connection cancelled. You can try again."
        : error?.code === -32002
          ? "A request is already open in your wallet. Check your wallet and try again."
          : "Could not connect. Unlock your wallet and try again.";
    } finally {
      if (attempt === requestId) {
        pending = false;
        render();
      }
    }
  }

  window.addEventListener("eip6963:announceProvider", (event) => {
    const { provider, info } = event.detail ?? {};
    const name = typeof info?.name === "string" ? info.name.trim().slice(0, 64) : "";
    if (!name || typeof provider?.request !== "function" || wallets.has(provider)) return;
    wallets.set(provider, name);
    if (dialog.open && !connection && !pending) renderWallets();
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));

  button.addEventListener("click", () => {
    message.textContent = "";
    dialog.showModal();
    if (!connection) window.dispatchEvent(new Event("eip6963:requestProvider"));
    render();
  });
  dialog.addEventListener("close", () => {
    if (!pending) return;
    pending = false;
    requestId++;
  });

  disconnect.addEventListener("click", () => clearConnection("Wallet disconnected from this app."));
  copy.addEventListener("click", async () => {
    const address = connection?.address;
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      message.textContent = "Address copied.";
    } catch {
      message.textContent = "Copy the address from the details above.";
    }
  });
})();
