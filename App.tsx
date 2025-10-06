/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/


import React, { useState, useCallback, useRef, useEffect } from 'react';
import ReactCrop, { type Crop, type PixelCrop } from 'react-image-crop';
import { generateEditedImage, generateFilteredImage, generateAdjustedImage } from './services/geminiService';
import Header from './components/Header';
import Spinner from './components/Spinner';
import FilterPanel from './components/FilterPanel';
import AdjustmentPanel from './components/AdjustmentPanel';
import CropPanel from './components/CropPanel';
import { UndoIcon, RedoIcon, EyeIcon, ZoomInIcon, ZoomOutIcon, ExpandIcon } from './components/icons';
import StartScreen from './components/StartScreen';
import LoginScreen from './components/LoginScreen';
import BuyCreditsModal from './components/BuyCreditsModal';

// Helper to convert a data URL string to a File object
const dataURLtoFile = (dataurl: string, filename: string): File => {
    const arr = dataurl.split(',');
    if (arr.length < 2) throw new Error("Invalid data URL");
    const mimeMatch = arr[0].match(/:(.*?);/);
    if (!mimeMatch || !mimeMatch[1]) throw new Error("Could not parse MIME type from data URL");

    const mime = mimeMatch[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while(n--){
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], filename, {type:mime});
}

// Helper to draw a checkerboard pattern for transparency
const drawCheckerboard = (ctx: CanvasRenderingContext2D, width: number, height: number) => {
    const size = 20;
    ctx.fillStyle = '#18181b'; // a dark gray for the base
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#27272a'; // a slightly lighter gray for the checks
    for (let y = 0; y < height; y += size) {
        for (let x = 0; x < width; x += size) {
            if ((x / size + y / size) % 2 === 0) {
                ctx.fillRect(x, y, size, size);
            }
        }
    }
};

type Tab = 'retouch' | 'adjust' | 'filters' | 'crop';
type User = { name: string; credits: number };

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [isBuyCreditsModalOpen, setIsBuyCreditsModalOpen] = useState(false);

  const [history, setHistory] = useState<File[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const [prompt, setPrompt] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('retouch');
  
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [aspect, setAspect] = useState<number | undefined>();
  const [isComparing, setIsComparing] = useState<boolean>(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const editorContainerRef = useRef<HTMLDivElement>(null);
  
  // Zoom and Pan State
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });


  const currentImage = history[historyIndex] ?? null;
  const originalImage = history[0] ?? null;

  const [currentImageUrl, setCurrentImageUrl] = useState<string | null>(null);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);

  const resetEditorState = useCallback(() => {
    setHistory([]);
    setHistoryIndex(-1);
    setError(null);
    setPrompt('');
    setActiveTab('retouch');
    setCrop(undefined);
    setCompletedCrop(undefined);
    setCurrentImageUrl(null);
    setOriginalImageUrl(null);
    setZoom(1);
    setPan({x: 0, y: 0});
  }, []);

  const handleLogin = useCallback((newUser: User) => {
    setUser(newUser);
    resetEditorState();
  }, [resetEditorState]);

  const handleLogout = useCallback(() => {
    setUser(null);
    resetEditorState();
  }, [resetEditorState]);
  
  const handlePurchaseCredits = useCallback((amount: number) => {
      setUser(prev => prev ? { ...prev, credits: prev.credits + amount } : null);
      setIsBuyCreditsModalOpen(false);
  }, []);


  // Effect to create and revoke object URLs safely for the current image
  useEffect(() => {
    if (currentImage) {
      const url = URL.createObjectURL(currentImage);
      setCurrentImageUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setCurrentImageUrl(null);
    }
  }, [currentImage]);
  
  // Effect to create and revoke object URLs safely for the original image
  useEffect(() => {
    if (originalImage) {
      const url = URL.createObjectURL(originalImage);
      setOriginalImageUrl(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setOriginalImageUrl(null);
    }
  }, [originalImage]);


  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const addImageToHistory = useCallback((newImageFile: File) => {
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push(newImageFile);
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
    // Reset transient states after an action
    setCrop(undefined);
    setCompletedCrop(undefined);
  }, [history, historyIndex]);

  const handleImageUpload = useCallback(async (file: File) => {
    setError(null);
    setIsLoading(true);

    try {
        const image = new Image();
        const url = URL.createObjectURL(file);
        
        const loadedImage = await new Promise<HTMLImageElement>((resolve, reject) => {
            image.onload = () => {
                URL.revokeObjectURL(url);
                resolve(image);
            };
            image.onerror = (err) => {
                URL.revokeObjectURL(url);
                reject(err);
            };
            image.src = url;
        });
        
        const PADDING_FACTOR = 1.5;
        const canvas = document.createElement('canvas');
        canvas.width = loadedImage.naturalWidth * PADDING_FACTOR;
        canvas.height = loadedImage.naturalHeight * PADDING_FACTOR;
        const ctx = canvas.getContext('2d');

        if (!ctx) throw new Error("Could not create canvas context");

        drawCheckerboard(ctx, canvas.width, canvas.height);
        
        const destX = (canvas.width - loadedImage.naturalWidth) / 2;
        const destY = (canvas.height - loadedImage.naturalHeight) / 2;
        ctx.drawImage(loadedImage, destX, destY);

        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error("Could not convert canvas to blob");

        const canvasFile = new File([blob], file.name.replace(/(\.[\w\d_-]+)$/i, '.png'), { type: 'image/png' });

        setHistory([canvasFile]);
        setHistoryIndex(0);
        setActiveTab('retouch');
        setCrop(undefined);
        setCompletedCrop(undefined);
    } catch (err) {
        console.error("Error processing upload:", err);
        setError("Could not process the uploaded image. Please try another file.");
    } finally {
        setIsLoading(false);
    }
}, []);

  const handleGenerate = useCallback(async () => {
    if (!currentImage) {
      setError('No image loaded to edit.');
      return;
    }
    if (!user || user.credits < 1) {
        setError("You don't have enough credits for this action.");
        return;
    }
    if (!completedCrop || completedCrop.width === 0 || completedCrop.height === 0) {
        setError('Please select an area on the image to perform an edit.');
        return;
    }

    setIsLoading(true);
    setError(null);
    
    try {
        let userTaskPrompt = prompt.trim();
        if (!userTaskPrompt) {
            userTaskPrompt = "The user did not provide a prompt. Your task is to perform a seamless object removal within the selected area. Fill the space with a realistic background that matches the surrounding context."
        }

        const editedImageUrl = await generateEditedImage(currentImage, userTaskPrompt, completedCrop);
        const newImageFile = dataURLtoFile(editedImageUrl, `edited-${Date.now()}.png`);
        addImageToHistory(newImageFile);
        setUser(prevUser => prevUser ? { ...prevUser, credits: prevUser.credits - 1 } : null);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to generate the image. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, prompt, completedCrop, addImageToHistory, user]);
  
  const handleApplyFilter = useCallback(async (filterPrompt: string) => {
    if (!currentImage) {
      setError('No image loaded to apply a filter to.');
      return;
    }
    if (!user || user.credits < 1) {
        setError("You don't have enough credits for this action.");
        return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
        const filteredImageUrl = await generateFilteredImage(currentImage, filterPrompt);
        const newImageFile = dataURLtoFile(filteredImageUrl, `filtered-${Date.now()}.png`);
        addImageToHistory(newImageFile);
        setUser(prevUser => prevUser ? { ...prevUser, credits: prevUser.credits - 1 } : null);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to apply the filter. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, addImageToHistory, user]);
  
  const handleApplyAdjustment = useCallback(async (adjustmentPrompt: string) => {
    if (!currentImage) {
      setError('No image loaded to apply an adjustment to.');
      return;
    }
    if (!user || user.credits < 1) {
        setError("You don't have enough credits for this action.");
        return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
        const adjustedImageUrl = await generateAdjustedImage(currentImage, adjustmentPrompt);
        const newImageFile = dataURLtoFile(adjustedImageUrl, `adjusted-${Date.now()}.png`);
        addImageToHistory(newImageFile);
        setUser(prevUser => prevUser ? { ...prevUser, credits: prevUser.credits - 1 } : null);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Failed to apply the adjustment. ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, [currentImage, addImageToHistory, user]);

  const handleApplyCrop = useCallback(() => {
    if (!completedCrop || !imgRef.current) {
        setError('Please select an area to crop.');
        return;
    }

    const image = imgRef.current;
    const canvas = document.createElement('canvas');
    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;
    
    canvas.width = completedCrop.width;
    canvas.height = completedCrop.height;
    const ctx = canvas.getContext('2d');

    if (!ctx) {
        setError('Could not process the crop.');
        return;
    }

    const pixelRatio = window.devicePixelRatio || 1;
    canvas.width = completedCrop.width * pixelRatio;
    canvas.height = completedCrop.height * pixelRatio;
    ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    ctx.imageSmoothingQuality = 'high';

    ctx.drawImage(
      image,
      completedCrop.x * scaleX,
      completedCrop.y * scaleY,
      completedCrop.width * scaleX,
      completedCrop.height * scaleY,
      0,
      0,
      completedCrop.width,
      completedCrop.height,
    );
    
    const croppedImageUrl = canvas.toDataURL('image/png');
    const newImageFile = dataURLtoFile(croppedImageUrl, `cropped-${Date.now()}.png`);
    addImageToHistory(newImageFile);

  }, [completedCrop, addImageToHistory]);

  const handleUndo = useCallback(() => {
    if (canUndo) {
      setHistoryIndex(historyIndex - 1);
    }
  }, [canUndo, historyIndex]);
  
  const handleRedo = useCallback(() => {
    if (canRedo) {
      setHistoryIndex(historyIndex + 1);
    }
  }, [canRedo, historyIndex]);

  const handleReset = useCallback(() => {
    if (history.length > 0) {
      setHistoryIndex(0);
      setError(null);
    }
  }, [history]);

  const handleUploadNew = useCallback(() => {
      resetEditorState();
  }, [resetEditorState]);

  const handleDownload = useCallback(() => {
    if (currentImage && history.length > 0) {
        const originalFile = history[0];
        // Get the original filename without the extension
        const baseName = originalFile.name.lastIndexOf('.') > 0 
            ? originalFile.name.substring(0, originalFile.name.lastIndexOf('.'))
            : originalFile.name;
        
        const defaultFilename = `${baseName}-pixshop-edit.png`;

        const userInput = window.prompt("Enter a filename for your download (optional):", defaultFilename);

        // If user cancels the prompt, do nothing.
        if (userInput === null) {
            return;
        }

        // Use default if input is empty, otherwise use user's input.
        let finalFilename = userInput.trim() || defaultFilename;

        // Ensure the filename ends with .png
        if (!finalFilename.toLowerCase().endsWith('.png')) {
            finalFilename += '.png';
        }

        const link = document.createElement('a');
        link.href = URL.createObjectURL(currentImage);
        link.download = finalFilename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(link.href);
    }
  }, [currentImage, history]);
  
  const handleFileSelect = (files: FileList | null) => {
    if (files && files[0]) {
      handleImageUpload(files[0]);
    }
  };

  // Zoom & Pan Handlers
  const handleWheel = useCallback((e: React.WheelEvent) => {
    if (!editorContainerRef.current) return;
    e.preventDefault();

    const rect = editorContainerRef.current.getBoundingClientRect();
    // FIX: Replaced invalid destructuring syntax with standard variable declarations.
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top; // Mouse position relative to container

    const zoomFactor = 1.1;
    const newZoom = e.deltaY < 0 ? zoom * zoomFactor : zoom / zoomFactor;
    const clampedZoom = Math.max(0.1, Math.min(10, newZoom));

    // Pan so the mouse pointer is the center of the zoom
    const newPan = {
        x: x - (x - pan.x) * (clampedZoom / zoom),
        y: y - (y - pan.y) * (clampedZoom / zoom)
    };

    setZoom(clampedZoom);
    setPan(newPan);
  }, [zoom, pan]);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    setIsPanning(true);
    setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
  }, [pan]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (isPanning) {
        setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
    }
  }, [isPanning, panStart]);

  const handleMouseUp = useCallback(() => {
    setIsPanning(false);
  }, []);
  
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === '=' || e.key === '+') {
            setZoom(z => Math.min(10, z * 1.2));
        }
        if (e.key === '-') {
            setZoom(z => Math.max(0.1, z / 1.2));
        }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const resetView = useCallback(() => {
    setZoom(1);
    setPan({x: 0, y: 0});
  }, []);

  const renderEditorContent = () => {
    if (error) {
       return (
           <div className="text-center animate-fade-in bg-red-500/10 border border-red-500/20 p-8 rounded-lg max-w-2xl mx-auto flex flex-col items-center gap-4">
            <h2 className="text-2xl font-bold text-red-300">An Error Occurred</h2>
            <p className="text-md text-red-400">{error}</p>
            <button
                onClick={() => setError(null)}
                className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-6 rounded-lg text-md transition-colors"
              >
                Try Again
            </button>
          </div>
        );
    }
    
    if (!currentImageUrl) {
      return <StartScreen onFileSelect={handleFileSelect} />;
    }

    const isRetouchOrCrop = activeTab === 'retouch' || activeTab === 'crop';

    const imageDisplay = (
        <div 
          style={{ 
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            cursor: isPanning ? 'grabbing' : (isRetouchOrCrop ? 'crosshair' : 'grab')
          }}
          className="transition-transform duration-100 ease-out"
        >
            <img
                ref={imgRef}
                key={currentImageUrl}
                src={isComparing ? originalImageUrl : currentImageUrl}
                alt="Current"
                className={`w-full h-auto object-contain rounded-xl`}
            />
        </div>
    );

    return (
      <div className="w-full max-w-7xl mx-auto flex flex-col items-center gap-6 animate-fade-in">
        <div 
            ref={editorContainerRef}
            className="relative w-full h-[65vh] shadow-2xl rounded-xl overflow-hidden bg-black/20 flex items-center justify-center"
            onWheel={handleWheel}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
        >
            {isLoading && (
                <div className="absolute inset-0 bg-black/70 z-30 flex flex-col items-center justify-center gap-4 animate-fade-in">
                    <Spinner />
                    <p className="text-gray-300">AI is working its magic...</p>
                </div>
            )}
            
            {isRetouchOrCrop ? (
              <ReactCrop 
                crop={crop} 
                onChange={c => setCrop(c)} 
                onComplete={c => setCompletedCrop(c)}
                aspect={activeTab === 'crop' ? aspect : undefined}
                className="max-h-full max-w-full"
              >
                {imageDisplay}
              </ReactCrop>
            ) : imageDisplay }
        </div>
        
        <div className="w-full bg-gray-800/80 border border-gray-700/80 rounded-lg p-2 flex items-center justify-center gap-2 backdrop-blur-sm">
            {(['retouch', 'crop', 'adjust', 'filters'] as Tab[]).map(tab => (
                 <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`w-full capitalize font-semibold py-3 px-5 rounded-md transition-all duration-200 text-base ${
                        activeTab === tab 
                        ? 'bg-gradient-to-br from-blue-500 to-cyan-400 text-white shadow-lg shadow-cyan-500/40' 
                        : 'text-gray-300 hover:text-white hover:bg-white/10'
                    }`}
                >
                    {tab}
                </button>
            ))}
        </div>
        
        <div className="w-full">
            {activeTab === 'retouch' && (
                <div className="flex flex-col items-center gap-4">
                    <p className="text-md text-gray-400">
                        {completedCrop?.width ? 'Describe your edit below, or leave blank to remove the object.' : 'Select an area on the image to make an edit.'}
                    </p>
                    <form onSubmit={(e) => { e.preventDefault(); handleGenerate(); }} className="w-full flex items-center gap-2">
                        <input
                            type="text"
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            placeholder={completedCrop?.width ? "e.g., 'change shirt to blue' or leave blank for removal" : "First select an area on the image"}
                            className="flex-grow bg-gray-800 border border-gray-700 text-gray-200 rounded-lg p-5 text-lg focus:ring-2 focus:ring-blue-500 focus:outline-none transition w-full disabled:cursor-not-allowed disabled:opacity-60"
                            disabled={isLoading || !completedCrop?.width}
                        />
                        <button 
                            type="submit"
                            className="bg-gradient-to-br from-blue-600 to-blue-500 text-white font-bold py-5 px-8 text-lg rounded-lg transition-all duration-300 ease-in-out shadow-lg shadow-blue-500/20 hover:shadow-xl hover:shadow-blue-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner disabled:from-gray-600 disabled:to-gray-500 disabled:shadow-none disabled:cursor-not-allowed disabled:transform-none"
                            disabled={isLoading || !completedCrop?.width || (user?.credits ?? 0) < 1}
                        >
                            {user && user.credits > 0 ? 'Generate | 1 Credit' : 'No Credits'}
                        </button>
                    </form>
                </div>
            )}
            {activeTab === 'crop' && <CropPanel onApplyCrop={handleApplyCrop} onSetAspect={setAspect} isLoading={isLoading} isCropping={!!completedCrop?.width && completedCrop.width > 0} />}
            {activeTab === 'adjust' && <AdjustmentPanel onApplyAdjustment={handleApplyAdjustment} isLoading={isLoading} credits={user?.credits ?? 0} />}
            {activeTab === 'filters' && <FilterPanel onApplyFilter={handleApplyFilter} isLoading={isLoading} credits={user?.credits ?? 0} />}
        </div>
        
        <div className="flex flex-wrap items-center justify-center gap-3 mt-6">
            <button onClick={() => setZoom(z => Math.min(10, z * 1.5))} className="p-3 bg-white/10 border border-white/20 rounded-md hover:bg-white/20" aria-label="Zoom In"><ZoomInIcon className="w-5 h-5" /></button>
            <button onClick={() => setZoom(z => Math.max(0.1, z / 1.5))} className="p-3 bg-white/10 border border-white/20 rounded-md hover:bg-white/20" aria-label="Zoom Out"><ZoomOutIcon className="w-5 h-5" /></button>
            <button onClick={resetView} className="p-3 bg-white/10 border border-white/20 rounded-md hover:bg-white/20" aria-label="Reset View"><ExpandIcon className="w-5 h-5" /></button>

            <div className="h-6 w-px bg-gray-600 mx-1 hidden sm:block"></div>

            <button 
                onClick={handleUndo}
                disabled={!canUndo}
                className="flex items-center justify-center text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-white/5"
                aria-label="Undo last action"
            >
                <UndoIcon className="w-5 h-5 mr-2" />
                Undo
            </button>
            <button 
                onClick={handleRedo}
                disabled={!canRedo}
                className="flex items-center justify-center text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-white/5"
                aria-label="Redo last action"
            >
                <RedoIcon className="w-5 h-5 mr-2" />
                Redo
            </button>
            
            <div className="h-6 w-px bg-gray-600 mx-1 hidden sm:block"></div>

            {canUndo && (
              <button 
                  onMouseDown={() => setIsComparing(true)}
                  onMouseUp={() => setIsComparing(false)}
                  onMouseLeave={() => setIsComparing(false)}
                  onTouchStart={() => setIsComparing(true)}
                  onTouchEnd={() => setIsComparing(false)}
                  className="flex items-center justify-center text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base"
                  aria-label="Press and hold to see original image"
              >
                  <EyeIcon className="w-5 h-5 mr-2" />
                  Compare
              </button>
            )}

            <button 
                onClick={handleReset}
                disabled={!canUndo}
                className="text-center bg-transparent border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/10 hover:border-white/30 active:scale-95 text-base disabled:opacity-50 disabled:cursor-not-allowed disabled:bg-transparent"
              >
                Reset
            </button>
            <button 
                onClick={handleUploadNew}
                className="text-center bg-white/10 border border-white/20 text-gray-200 font-semibold py-3 px-5 rounded-md transition-all duration-200 ease-in-out hover:bg-white/20 hover:border-white/30 active:scale-95 text-base"
            >
                Upload New
            </button>

            <button 
                onClick={handleDownload}
                className="flex-grow sm:flex-grow-0 ml-auto bg-gradient-to-br from-green-600 to-green-500 text-white font-bold py-3 px-5 rounded-md transition-all duration-300 ease-in-out shadow-lg shadow-green-500/20 hover:shadow-xl hover:shadow-green-500/40 hover:-translate-y-px active:scale-95 active:shadow-inner text-base"
            >
                Download Image
            </button>
        </div>
      </div>
    );
  };
  
  return (
    <div className="min-h-screen text-gray-100 flex flex-col">
      <Header user={user} onLogout={handleLogout} onBuyCredits={() => setIsBuyCreditsModalOpen(true)} />
      <main className={`flex-grow w-full max-w-[1600px] mx-auto p-4 md:p-8 flex justify-center ${!user || !currentImage ? 'items-center' : 'items-start'}`}>
        {!user ? <LoginScreen onLogin={handleLogin} /> : renderEditorContent()}
      </main>
      <BuyCreditsModal
        isOpen={isBuyCreditsModalOpen}
        onClose={() => setIsBuyCreditsModalOpen(false)}
        onPurchase={handlePurchaseCredits}
      />
    </div>
  );
};

export default App;