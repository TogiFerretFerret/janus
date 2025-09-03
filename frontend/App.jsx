const { useState, useEffect, useRef, useCallback } = React;

// --- API Configuration ---
const API_BASE_URL = "/api"; 

const api = {
    getConversation: async () => {
        const response = await fetch(`${API_BASE_URL}/conversation`);
        if (response.status === 404) return null;
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    createConversation: async (log_primary_json, log_decoy_json) => {
        const response = await fetch(`${API_BASE_URL}/conversation`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ log_primary_json, log_decoy_json }),
        });
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    updateConversation: async (log_primary_json, log_decoy_json) => {
        const response = await fetch(`${API_BASE_URL}/conversation`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ log_primary_json, log_decoy_json }),
        });
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    uploadFile: async (fileBlob) => {
        const formData = new FormData();
        formData.append('file', fileBlob);
        const response = await fetch(`${API_BASE_URL}/files`, { method: 'POST', body: formData });
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    getFile: async (fileId) => {
        const response = await fetch(`${API_BASE_URL}/files/${fileId}`);
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.blob();
    },
    stageMessage: async (encrypted_message_json) => {
        const response = await fetch(`${API_BASE_URL}/messages/stage`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ encrypted_message_json }),
        });
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    getStagedMessages: async () => {
        const response = await fetch(`${API_BASE_URL}/messages/stage`);
        if (!response.ok) throw new Error(`Server responded with ${response.status}`);
        return response.json();
    },
    deleteStagedMessage: async (message_id) => {
         const response = await fetch(`${API_BASE_URL}/messages/stage/${message_id}`, { method: 'DELETE' });
         if (!response.ok) throw new Error(`Server responded with ${response.status}`);
         return response.json();
    }
};

// --- Main App Component ---
function App() {
    const [appState, setAppState] = useState('loading');
    const [clientType, setClientType] = useState(null);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(true);
    
    const [passwords, setPasswords] = useState({ a: null, b: null });
    const [decryptedLogs, setDecryptedLogs] = useState(null);
    const [messages, setMessages] = useState([]);

    useEffect(() => {
        const checkServerState = async () => {
            try {
                const conversation = await api.getConversation();
                const savedClientType = localStorage.getItem('janusClientType');

                if (!conversation) {
                    localStorage.setItem('janusClientType', 'alpha');
                    setClientType('alpha');
                    setAppState('setup');
                } else {
                    if (savedClientType) {
                        setClientType(savedClientType);
                        setAppState('login');
                    } else {
                        localStorage.setItem('janusClientType', 'beta');
                        setClientType('beta');
                        setAppState('login');
                    }
                }
            } catch (e) {
                setError("Could not connect to the server. Is it running?");
                console.error(e);
            } finally {
                setIsLoading(false);
            }
        };
        checkServerState();
    }, []);

    const handleLogout = () => { window.location.reload(); };
    
    const renderContent = () => {
        if (isLoading || appState === 'loading') {
            return <div className="text-center p-4 m-auto">Loading...</div>;
        }
        switch (appState) {
            case 'login':
                return <LoginScreen 
                            setAppState={setAppState} setError={setError} setIsLoading={setIsLoading} 
                            setPasswords={setPasswords} setMessages={setMessages}
                            setDecryptedLogs={setDecryptedLogs}
                            clientType={clientType} />;
            case 'chat':
                return <ChatScreen 
                            key={JSON.stringify(passwords)}
                            passwords={passwords} messages={messages} setMessages={setMessages}
                            decryptedLogs={decryptedLogs} setDecryptedLogs={setDecryptedLogs}
                            clientType={clientType} />;
            case 'setup':
            default:
                return <SetupScreen 
                            setAppState={setAppState} setError={setError} setIsLoading={setIsLoading} />;
        }
    };

    return (
        <div className="bg-gray-900 text-white min-h-screen flex flex-col items-center justify-center p-4">
            <div className="w-full max-w-4xl h-[95vh] mx-auto flex flex-col">
                <div className="flex justify-between items-center mb-4 flex-shrink-0">
                    <h1 className="text-2xl font-bold text-gray-300">
                        Project Janus <span className="text-sm font-mono text-cyan-400">{clientType ? `(${clientType})` : ''}</span>
                    </h1>
                     {appState === 'chat' && <button onClick={handleLogout} className="text-sm bg-red-600 hover:bg-red-700 rounded-md px-3 py-1">Logout</button>}
                </div>
                <div className="bg-gray-800 p-4 rounded-lg shadow-xl w-full h-full flex flex-col">
                    {error && <div className="bg-red-800 text-white p-3 rounded-md mb-4 text-center" onClick={() => setError('')}>{error} (click to dismiss)</div>}
                    {renderContent()}
                </div>
            </div>
        </div>
    );
}

function SetupScreen({ setAppState, setError, setIsLoading }) {
    const [passA, setPassA] = useState('');
    const [passB, setPassB] = useState('');

    const handleCreate = async () => {
        if (!passA || !passB) { setError("Both passwords are required."); return; }
        if (passA === passB) { setError("Passwords must be different."); return; }
        setIsLoading(true); setError('');
        try {
            const emptyLog = { public_messages: [], private_messages: [] };
            const encryptedPrimary = await encryptDataWithPassword(passA, emptyLog);
            const encryptedDecoy = await encryptDataWithPassword(passB, { public_messages: [] });
            await api.createConversation(encryptedPrimary, encryptedDecoy);
            setAppState('login');
        } catch (e) {
            setError(`Failed to create conversation: ${e.message}`);
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="w-full max-w-md mx-auto my-auto">
            <h2 className="text-xl mb-4 text-center">First Time Setup</h2>
            <p className="text-sm text-gray-400 mb-6 text-center">Create the secure conversation. You will be Client Alpha.</p>
            <div className="space-y-4">
                <input type="password" value={passA} onChange={e => setPassA(e.target.value)} placeholder="Primary Password (Secret)" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" />
                <input type="password" value={passB} onChange={e => setPassB(e.target.value)} placeholder="Decoy Password (Plausible)" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" />
            </div>
            <div className="mt-6 flex">
                <button onClick={handleCreate} className="w-full bg-green-600 hover:bg-green-700 p-2 rounded-md font-bold">Create Conversation</button>
            </div>
        </div>
    );
}

function LoginScreen({ setAppState, setError, setIsLoading, setPasswords, setMessages, setDecryptedLogs, clientType }) {
    const [password, setPassword] = useState('');
    const [passwordA, setPasswordA] = useState('');
    const [passwordB, setPasswordB] = useState('');
    
    var [betaLoginStep, setBetaLoginStep] = useState(1);
	var betterPrimPass = useRef('');
    var [betaPrimaryPass, setBetaPrimaryPass] = useState('');


    const handleLoginAlpha = async () => {
        if (!passwordA || !passwordB) { setError("Both passwords are required for Client Alpha."); return; }
        setIsLoading(true); setError('');
        try {
            const serverData = await api.getConversation();
            if (!serverData) { throw new Error("Conversation not found on server."); }
            const decryptedPrimaryLog = await decryptDataWithPassword(passwordA, serverData.log_primary_json);
            await decryptDataWithPassword(passwordB, serverData.log_decoy_json);
            
            setPasswords({ a: passwordA, b: passwordB });
            setDecryptedLogs(decryptedPrimaryLog);
            setMessages([...decryptedPrimaryLog.public_messages, ...decryptedPrimaryLog.private_messages].sort((a,b) => a.timestamp - b.timestamp));
            setAppState('chat');
        } catch (e) {
            setError(`Login failed. Check passwords. Error: ${e.message}`);
        } finally {
            setIsLoading(false);
        }
    };
    
    const handleLoginBetaStep1 = async () => {
        if (!password) { setError("Password is required."); return; }
        setIsLoading(true);
        setError('');
		var p1correct=false;

        try {
            const serverData = await api.getConversation();
            if (!serverData) {
                throw new Error("Conversation not found on server.");
            }

            // Attempt to decrypt primary log
            try {
                await decryptDataWithPassword(password, serverData.log_primary_json);
                // If we get here, it's the primary password.
                setBetaPrimaryPass(password);
				betterPrimPass.current=password;
				setBetaLoginStep(2);
				p1correct=true;
				handleLoginBetaStep2(); // automatically proceed to step 2
				setIsLoading(false); // Force re-render to show step 2
				return;
            } catch (primaryError) {
                // Not the primary password, that's fine. We'll try the decoy next.
            }

            // Attempt to decrypt decoy log
            try {
				if(p1correct) return; // already succeeded
                const decryptedDecoyLog = await decryptDataWithPassword(password, serverData.log_decoy_json);
                // If we get here, it's the decoy password.
                setPasswords({ a: null, b: password });
                setDecryptedLogs({ public_messages: decryptedDecoyLog.public_messages, private_messages: [] });
                setMessages([...decryptedDecoyLog.public_messages].sort((a,b) => a.timestamp - b.timestamp));
                setAppState('chat');
                // The component will unmount, but the parent's isLoading state needs to be reset.
                setIsLoading(false); 
                return; // Stop execution
            } catch (decoyError) {
                // If we get here, both passwords failed.
                throw new Error("Incorrect password.");
            }

        } catch (e) {
            setError(`Login failed: ${e.message}`);
            setIsLoading(false);
        }
    };

    const handleLoginBetaStep2 = async () => {
        if (!password) { setError("Decoy password is required."); return; }
        setIsLoading(true); setError('');
        try {
            const serverData = await api.getConversation();
            if (!serverData) { throw new Error("Conversation not found on server."); }
			var pwd="pokemon";
            await decryptDataWithPassword(pwd, serverData.log_decoy_json);
            const decryptedPrimaryLog = await decryptDataWithPassword(betterPrimPass.current, serverData.log_primary_json);
            setPasswords({ a: betterPrimPass.current, b: pwd });
            setDecryptedLogs(decryptedPrimaryLog);
            setMessages([...decryptedPrimaryLog.public_messages, ...decryptedPrimaryLog.private_messages].sort((a,b) => a.timestamp - b.timestamp));
            setAppState('chat');
        } catch (e) {
            setError(`Login failed. Incorrect decoy password.`);
        } finally {
            setIsLoading(false);
        }
    };


    return (
        <div className="w-full max-w-md mx-auto my-auto">
            <h2 className="text-xl mb-4 text-center">Login</h2>
            {clientType === 'alpha' ? (
                <div className="space-y-4">
                    <p className="text-sm text-gray-400 text-center">Enter passwords to access the conversation.</p>
                    <input type="password" value={passwordA} onChange={e => setPasswordA(e.target.value)} placeholder="Primary Password" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" />
                    <input type="password" value={passwordB} onChange={e => setPasswordB(e.target.value)} placeholder="Decoy Password" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" />
                    <button onClick={handleLoginAlpha} className="w-full bg-cyan-600 hover:bg-cyan-700 p-2 rounded-md font-bold">Login as Alpha</button>
                </div>
            ) : ( 
                betaLoginStep === 1 ? (
                    <div className="space-y-4">
                        <p className="text-sm text-gray-400 text-center">Enter password to access the conversation.</p>
                        <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter Password" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" onKeyDown={e => e.key === 'Enter' && handleLoginBetaStep1()} />
                        <button onClick={handleLoginBetaStep1} className="w-full bg-purple-600 hover:bg-purple-700 p-2 rounded-md font-bold">Login as Beta</button>
                    </div>
                ) : (
                    <div className="space-y-4">
                        <p className="text-sm text-gray-400 text-center">Secure Password Accepted. <br/> Please enter the Decoy Password to proceed.</p>
                        <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter Decoy Password" className="w-full p-2 bg-gray-700 rounded-md border border-gray-600" onKeyDown={e => e.key === 'Enter' && handleLoginBetaStep2()} />
                        <button onClick={handleLoginBetaStep2} className="w-full bg-purple-600 hover:bg-purple-700 p-2 rounded-md font-bold">Complete Login</button>
                    </div>
                )
            )}
        </div>
    );
}


function ChatScreen({ passwords, messages, setMessages, decryptedLogs, setDecryptedLogs, clientType }) {
    const [newMessage, setNewMessage] = useState('');
    const [isSending, setIsSending] = useState(false);
    const [isPublic, setIsPublic] = useState(true);
    const messagesEndRef = useRef(null);
    const fileInputRef = useRef(null);
    
    const [originalBlobs, setOriginalBlobs] = useState({ primary: null, decoy: null });

    const canWrite = passwords.a !== null && passwords.b !== null;
    const inPrimaryMode = passwords.a !== null;

    useEffect(() => {
        // Fetch the initial blobs when the component mounts with valid passwords
        const fetchInitialBlobs = async () => {
            if (passwords.a || passwords.b) {
                try {
                    const serverData = await api.getConversation();
                    if(serverData) {
                       setOriginalBlobs({ primary: serverData.log_primary_json, decoy: serverData.log_decoy_json });
                    }
                } catch(e) {
                    console.error("Failed to fetch initial blobs", e);
                }
            }
        };
        fetchInitialBlobs();
    }, [passwords]);

    const pollServer = useCallback(async () => {
        if (isSending) return;

        if (clientType === 'alpha') {
            try {
                const stagedMessages = await api.getStagedMessages();
                if (stagedMessages.length > 0) {
                    let logsChanged = false;
                    let currentLogs = JSON.parse(JSON.stringify(decryptedLogs));
                    
                    for (const staged of stagedMessages) {
                        let decryptedMessage = null;
                        try {
                            decryptedMessage = await decryptDataWithPassword(passwords.b, staged.encrypted_message_json);
                            currentLogs.public_messages.push(decryptedMessage);
                            logsChanged = true;
                        } catch (e) {
                            try {
                                decryptedMessage = await decryptDataWithPassword(passwords.a, staged.encrypted_message_json);
                                currentLogs.private_messages.push(decryptedMessage);
                                logsChanged = true;
                            } catch (e2) { console.error("Could not decrypt staged message with either key:", staged.id, e2); }
                        }
                        if(decryptedMessage){ await api.deleteStagedMessage(staged.id); }
                    }

                    if (logsChanged) {
                        const serverData = await api.getConversation();
                        const finalEncryptedPrimary = await reEncryptDataWithPassword(passwords.a, serverData.log_primary_json, currentLogs);
                        const finalEncryptedDecoy = await reEncryptDataWithPassword(passwords.b, serverData.log_decoy_json, { public_messages: currentLogs.public_messages });
                        await api.updateConversation(finalEncryptedPrimary, finalEncryptedDecoy);
                        setOriginalBlobs({ primary: finalEncryptedPrimary, decoy: finalEncryptedDecoy });
                        updateLocalState(currentLogs);
                    }
                }
            } catch (e) { console.error("Error processing staged messages:", e); }
        } else { // Beta client polling
            try {
                const serverData = await api.getConversation();
                if(!serverData) return;
                
                const blobToCheck = inPrimaryMode ? serverData.log_primary_json : serverData.log_decoy_json;
                const localBlob = inPrimaryMode ? originalBlobs.primary : originalBlobs.decoy;
                
                if (localBlob && blobToCheck.length !== localBlob.length) {
                    const password = inPrimaryMode ? passwords.a : passwords.b;
                    if (!password) return; 
                    const newLog = await decryptDataWithPassword(password, blobToCheck);
                    
                    const newMessages = [...(newLog.public_messages || []), ...(newLog.private_messages || [])];
                    const oldMessages = decryptedLogs ? [...(decryptedLogs.public_messages || []), ...(decryptedLogs.private_messages || [])] : [];

                    if (newMessages.length !== oldMessages.length) {
                        setOriginalBlobs(serverData);
                        updateLocalState(newLog);
                    }
                }
            } catch(e) { console.error("Error polling for updates:", e); }
        }
    }, [clientType, passwords, decryptedLogs, originalBlobs, isSending]);

    useEffect(() => {
        const intervalId = setInterval(pollServer, 3000);
        return () => clearInterval(intervalId);
    }, [pollServer]);

    useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

    const handleSendMessage = async () => {
        if (!newMessage.trim() && !fileInputRef.current?.files?.length) return;
        setIsSending(true);

        try {
            const serverData = await api.getConversation(); // Get latest blobs before sending
            if (!serverData) throw new Error("Could not fetch conversation state before sending.");

            if (canWrite) {
                const currentLogs = JSON.parse(JSON.stringify(decryptedLogs));
                const message = await createMessageObject();
                if (!message) return;
                
                if (isPublic) { currentLogs.public_messages.push(message); } 
                else { currentLogs.private_messages.push(message); }
        
                const finalEncryptedPrimary = await reEncryptDataWithPassword(passwords.a, serverData.log_primary_json, currentLogs);
                const finalEncryptedDecoy = await reEncryptDataWithPassword(passwords.b, serverData.log_decoy_json, { public_messages: currentLogs.public_messages });
        
                await api.updateConversation(finalEncryptedPrimary, finalEncryptedDecoy);
                setOriginalBlobs({ primary: finalEncryptedPrimary, decoy: finalEncryptedDecoy });
                updateLocalState(currentLogs);

            } else { // Beta in decoy mode
                const message = await createMessageObject();
                if (!message) return;
                const encryptedMessage = await encryptDataWithPassword(passwords.b, message);
                await api.stageMessage(encryptedMessage);
                
                const currentLogs = JSON.parse(JSON.stringify(decryptedLogs));
                currentLogs.public_messages.push(message);
                updateLocalState(currentLogs);
            }
        } catch (e) {
            console.error("Send message failed:", e);
            alert("Error sending message: " + e.message);
        } finally {
            setNewMessage('');
            if (fileInputRef.current) fileInputRef.current.value = '';
            setIsSending(false);
        }
    };

    const createMessageObject = async () => {
        let fileInfo = null;
        const file = fileInputRef.current?.files?.[0];
        if (file) {
             const fileKey = await generateFileKey();
             const encryptedFileBlob = new Blob([await encryptFile(fileKey, await file.arrayBuffer())]);
             const { file_id } = await api.uploadFile(encryptedFileBlob);
             fileInfo = { file_id, key: await exportKey(fileKey), name: file.name, type: file.type };
        }
        return { id: Date.now(), timestamp: Date.now(), sender: clientType, text: newMessage, file: fileInfo };
    };

    const updateLocalState = (updatedLogs) => {
        setDecryptedLogs(updatedLogs);
        setMessages([...(updatedLogs.public_messages || []), ...(updatedLogs.private_messages || [])].sort((a,b) => a.timestamp - b.timestamp));
    };

    return (
        <div className="h-full flex flex-col">
            <div className="flex-grow overflow-y-auto p-4 space-y-4 bg-gray-700 rounded-t-lg">
                {messages.map(msg => <Message key={msg.id} msg={msg} decryptedLogs={decryptedLogs} clientType={clientType} />)}
                <div ref={messagesEndRef} />
            </div>
            <div className="flex-shrink-0 p-4 bg-gray-800 rounded-b-lg border-t border-gray-600">
                <div className="flex items-center space-x-2">
                    <input type="text" value={newMessage} onChange={e => setNewMessage(e.target.value)} onKeyDown={e => e.key === 'Enter' && !isSending && handleSendMessage()} placeholder="Type a message..." className="w-full p-2 bg-gray-600 rounded-md border border-gray-500" disabled={isSending}/>
                    <input type="file" ref={fileInputRef} className="hidden" onChange={() => setNewMessage(fileInputRef.current?.files?.[0]?.name || '')} />
                    <button onClick={() => fileInputRef.current.click()} className="p-2 bg-gray-600 rounded-md hover:bg-gray-500" disabled={isSending}>📎</button>
                    
                    {canWrite && inPrimaryMode && (
                        <button onClick={() => setIsPublic(!isPublic)} className={`p-2 rounded-md font-semibold ${isPublic ? 'bg-green-600' : 'bg-red-600'}`} disabled={isSending}>
                            {isPublic ? 'Public' : 'Private'}
                        </button>
                    )}
                   
                    <button onClick={handleSendMessage} className="bg-cyan-600 hover:bg-cyan-700 p-2 rounded-md font-bold" disabled={isSending}>{isSending ? '...' : 'Send'}</button>
                </div>
            </div>
        </div>
    );
}

function Message({ msg, decryptedLogs, clientType }) {
    const isPrivate = decryptedLogs?.private_messages?.some(pm => pm.id === msg.id) ?? false;
    const isOwnMessage = msg.sender === clientType;

    const handleFileDownload = async (fileInfo) => {
        try {
            const fileKey = await importKey(fileInfo.key);
            const encryptedBlob = await api.getFile(fileInfo.file_id);
            const decryptedBuffer = await decryptFile(fileKey, await encryptedBlob.arrayBuffer());
            const blob = new Blob([decryptedBuffer], { type: fileInfo.type });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = fileInfo.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        } catch (e) {
            console.error("Download failed:", e);
            alert("Failed to decrypt and download file.");
        }
    };
    
    return (
        <div className={`flex ${isOwnMessage ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-xs md:max-w-md lg:max-w-lg p-3 rounded-lg ${isOwnMessage ? 'bg-cyan-700' : 'bg-gray-600'}`}>
                {isPrivate && <div className="text-xs font-bold text-red-400 mb-1">PRIVATE</div>}
                {msg.text && <p className="text-white break-words">{msg.text}</p>}
                {msg.file && (
                     <div className="mt-2 p-2 bg-gray-800 rounded-md flex items-center justify-between cursor-pointer hover:bg-gray-900" onClick={() => handleFileDownload(msg.file)}>
                        <span className="truncate text-sm text-gray-300">{msg.file.name}</span>
                        <span className="text-cyan-400 ml-2">↓</span>
                    </div>
                )}
                <div className="text-xs text-gray-400 mt-1 text-right">{new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</div>
            </div>
        </div>
    );
}

ReactDOM.createRoot(document.getElementById('root')).render(<App />);


