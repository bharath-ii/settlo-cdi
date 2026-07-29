import React, { useState, useEffect } from 'react';
import { Home, PlusCircle, List, MapPin, MessageSquare, Phone, Calendar, Mail } from 'lucide-react';
import { GoogleMap, useJsApiLoader, Marker, StandaloneSearchBox } from '@react-google-maps/api';
import { saveFullDatabase } from '../utils/api';

const GOOGLE_MAPS_API_KEY = "AIzaSyDU7d-rl_p88O4tel70xd5UKPA3x8n5foU";
const libraries = ['places', 'drawing', 'geometry'];

const defaultCenter = {
  lat: 20.5937,
  lng: 78.9629 // Center of India
};

const SignaturePad = ({ onSign }) => {
    const canvasRef = React.useRef(null);
    const [isDrawing, setIsDrawing] = useState(false);
    const [isEmpty, setIsEmpty] = useState(true);

    const getCoordinates = (e) => {
        const canvas = canvasRef.current;
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;

        let clientX = e.clientX;
        let clientY = e.clientY;
        if (e.touches && e.touches.length > 0) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        }

        return {
            offsetX: (clientX - rect.left) * scaleX,
            offsetY: (clientY - rect.top) * scaleY
        };
    };

    const startDrawing = (e) => {
        const { offsetX, offsetY } = getCoordinates(e);
        const ctx = canvasRef.current.getContext('2d');
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(offsetX, offsetY);
        setIsDrawing(true);
        setIsEmpty(false);
    };

    const draw = (e) => {
        if (!isDrawing) return;
        const { offsetX, offsetY } = getCoordinates(e);
        const ctx = canvasRef.current.getContext('2d');
        ctx.lineTo(offsetX, offsetY);
        ctx.stroke();
    };

    const endDrawing = () => {
        if (!isDrawing) return;
        setIsDrawing(false);
        onSign(canvasRef.current.toDataURL());
    };

    const clear = () => {
        const ctx = canvasRef.current.getContext('2d');
        ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
        setIsEmpty(true);
        onSign(null);
    };

    const handleUpload = (e) => {
        const file = e.target.files[0];
        if (!file) return;
        
        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                const canvas = canvasRef.current;
                const ctx = canvas.getContext('2d');
                
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                
                const scale = Math.min(canvas.width / img.width, canvas.height / img.height);
                const x = (canvas.width / 2) - (img.width / 2) * scale;
                const y = (canvas.height / 2) - (img.height / 2) * scale;
                
                ctx.drawImage(img, x, y, img.width * scale, img.height * scale);
                setIsEmpty(false);
                onSign(canvas.toDataURL());
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    };

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <div style={{ border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', background: '#fff', overflow: 'hidden' }}>
                <canvas
                    ref={canvasRef}
                    width={400}
                    height={150}
                    style={{ width: '100%', height: '150px', touchAction: 'none' }}
                    onMouseDown={startDrawing}
                    onMouseMove={draw}
                    onMouseUp={endDrawing}
                    onMouseLeave={endDrawing}
                    onTouchStart={startDrawing}
                    onTouchMove={draw}
                    onTouchEnd={endDrawing}
                />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: '0.8rem', color: 'var(--primary)', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: '500' }}>
                    <input type="file" accept="image/*" onChange={handleUpload} style={{ display: 'none' }} />
                    Upload Image Instead
                </label>
                <button type="button" onClick={clear} style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', background: 'transparent', border: 'none', cursor: 'pointer' }}>Clear Signature</button>
            </div>
        </div>
    );
};


export default function OwnerPortal({ database, setDatabase, showToast }) {
    const { isLoaded } = useJsApiLoader({
        id: 'google-map-script',
        googleMapsApiKey: GOOGLE_MAPS_API_KEY,
        libraries: libraries
    });

    const [searchBox, setSearchBox] = useState(null);
    const [mapCenter, setMapCenter] = useState(defaultCenter);
    const [mapZoom, setMapZoom] = useState(4);

    const onSearchBoxLoad = ref => setSearchBox(ref);
    const onPlacesChanged = () => {
        if (searchBox) {
            const places = searchBox.getPlaces();
            if (places && places.length > 0) {
                const place = places[0];
                if (place.geometry && place.geometry.location) {
                    const lat = place.geometry.location.lat();
                    const lng = place.geometry.location.lng();
                    setMapCenter({ lat, lng });
                    setMapZoom(15);
                    setFormData(prev => ({ ...prev, lat, lng }));
                }
            }
        }
    };

    const handleCurrentLocation = () => {
        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    const lat = position.coords.latitude;
                    const lng = position.coords.longitude;
                    setMapCenter({ lat, lng });
                    setMapZoom(15);
                    setFormData(prev => ({ ...prev, lat, lng }));
                },
                (error) => {
                    showToast("Could not get your location", "error");
                }
            );
        } else {
            showToast("Geolocation is not supported by your browser", "warning");
        }
    };

    const [activeTab, setActiveTab] = useState('post');
    const [uploading, setUploading] = useState(false);
    const [formData, setFormData] = useState({
        category: 'rental_house',
        title: '',
        location: '',
        street: '',
        pincode: '',
        locationPrivacy: 'exact',
        lat: null,
        lng: null,
        rentAmount: '',
        bogithuAmount: '',
        bogithuYears: '',
        description: '',
        landmark: '',
        contactName: '',
        contactPhone: '',
        signature: null,
        media: [],
        paymentReceived: false
    });

    const handleInputChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({ 
            ...prev, 
            [name]: type === 'checkbox' ? checked : value 
        }));
    };

    const handleFileUpload = async (e) => {
        const files = Array.from(e.target.files);
        if (!files.length) return;
        
        setUploading(true);
        const uploadedMedia = [...formData.media];

        for (const file of files) {
            const isVideo = file.type.startsWith('video/');
            const formDataPayload = new FormData();
            formDataPayload.append('file', file);
            
            try {
                const endpoint = isVideo ? '/api/upload/video' : '/api/upload/image';
                const res = await fetch(endpoint, {
                    method: 'POST',
                    body: formDataPayload
                });
                
                const data = await res.json();
                if (data.url) {
                    uploadedMedia.push({
                        type: isVideo ? 'video' : 'image',
                        url: data.url
                    });
                } else {
                    showToast(`Failed to upload ${file.name}`, 'error');
                }
            } catch (err) {
                console.error("Upload error:", err);
                showToast(`Error uploading ${file.name}`, 'error');
            }
        }
        
        setFormData(prev => ({ ...prev, media: uploadedMedia }));
        setUploading(false);
        e.target.value = ''; // reset file input
    };

    const removeMedia = (index) => {
        const newMedia = [...formData.media];
        newMedia.splice(index, 1);
        setFormData(prev => ({ ...prev, media: newMedia }));
    };
    
    const ownerListingsCount = formData.contactPhone ? (database.ownerListings || []).filter(l => l.ownerPhone === formData.contactPhone).length : 0;
    const isFree = ownerListingsCount < 25;

    const handleSubmit = async (e) => {
        e.preventDefault();
        
        if (!formData.lat || !formData.lng) {
            showToast("Please pin the location on the map.", "warning");
            return;
        }

        if (!formData.signature) {
            showToast("Landlord signature is required.", "warning");
            return;
        }

        if (!isFree && !formData.paymentReceived) {
            showToast("Payment must be received for uploads past the free quota.", "warning");
            return;
        }

        const newDatabase = { ...database };
        if (!newDatabase.ownerListings) {
            newDatabase.ownerListings = [];
        }

        const expiryDate = new Date();
        expiryDate.setMonth(expiryDate.getMonth() + 3);

        const newListing = {
            id: 'listing_' + Date.now(),
            ...formData,
            status: 'available',
            createdAt: new Date().toISOString(),
            isFreeUpload: isFree,
            feePaid: isFree ? 0 : 500, // Assuming fixed fee or entered amount
            expiryDate: expiryDate.toISOString()
        };
        // Clean up internal formData properties from the final listing object
        delete newListing.paymentReceived;

        newDatabase.ownerListings.push(newListing);
        try {
            await saveFullDatabase(newDatabase);
            setDatabase(newDatabase);
            showToast("Property posted successfully! It is now live on the map.", "success");
            
            setFormData({
                category: 'rental_house',
                title: '',
                location: '',
                street: '',
                pincode: '',
                locationPrivacy: 'exact',
                lat: null,
                lng: null,
                rentAmount: '',
                bogithuAmount: '',
                bogithuYears: '',
                description: '',
                landmark: '',
                contactName: '',
                contactPhone: '',
                signature: null,
                media: [],
                paymentReceived: false
            });
            setActiveTab('list');
        } catch (err) {
            console.error(err);
            showToast("Failed to save property. Please try again.", "error");
        }
    };

    // For the staff view, show ALL properties so they can manage them, or they can search.
    // We'll show all properties for now.
    const myProperties = (database.ownerListings || []);
    
    // Inquiries can be all inquiries across the system for staff visibility
    const myInquiries = (database.inquiries || []);

    return (
        <div style={{ display: 'flex', width: '100%', height: '100%', background: 'var(--bg-main)', color: 'var(--text-primary)' }}>
            <div className="nav-sidebar" style={{ width: '240px', borderRight: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column' }}>
                <div style={{ padding: '24px', borderBottom: '1px solid var(--border-color)' }}>
                    <h2 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <Home size={24} color="var(--primary)" />
                        CRM Portal
                    </h2>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '4px' }}>Staff Property Upload</p>
                </div>
                
                <div className="nav-links" style={{ padding: '16px 12px', display: 'flex', flexDirection: 'column', gap: '8px', flex: 1 }}>
                    <button className={`nav-item ${activeTab === 'post' ? 'active' : ''}`} onClick={() => setActiveTab('post')}>
                        <PlusCircle size={18} /><span>Post Property</span>
                    </button>
                    <button className={`nav-item ${activeTab === 'list' ? 'active' : ''}`} onClick={() => setActiveTab('list')}>
                        <List size={18} /><span>All Properties</span>
                    </button>
                    <button className={`nav-item ${activeTab === 'inquiries' ? 'active' : ''}`} onClick={() => setActiveTab('inquiries')}>
                        <MessageSquare size={18} /><span>All Inquiries</span>
                    </button>
                    <button className="nav-item" onClick={() => { window.location.href = '/'; }} style={{ marginTop: 'auto' }}>
                        <Home size={18} /><span>Back to Site</span>
                    </button>
                </div>
            </div>

            <div style={{ flex: 1, padding: '32px', overflowY: 'auto' }}>
                {activeTab === 'post' && (
                    <div style={{ maxWidth: '1200px', margin: '0 auto', background: 'var(--bg-surface)', padding: '32px', borderRadius: 'var(--radius-lg)', border: '1px solid var(--border-color)' }}>
                        <h2 style={{ marginBottom: '16px', fontSize: '1.5rem', fontWeight: 700 }}>Post Property on Behalf of Landlord</h2>
                        
                        {formData.contactPhone && (
                            isFree ? (
                                <div style={{ padding: '12px', background: 'rgba(22, 163, 74, 0.1)', borderRadius: '6px', border: '1px solid #16a34a', color: 'var(--text-primary)', marginBottom: '24px' }}>
                                    <strong style={{ color: '#16a34a' }}>Free Upload Available</strong>: Landlord {formData.contactPhone} has {25 - ownerListingsCount} free upload{25 - ownerListingsCount !== 1 ? 's' : ''} remaining! (3 months validity)
                                </div>
                            ) : (
                                <div style={{ padding: '12px', background: 'rgba(234, 179, 8, 0.1)', borderRadius: '6px', border: '1px solid #eab308', color: 'var(--text-primary)', marginBottom: '24px' }}>
                                    <strong style={{ color: '#eab308' }}>Quota Exceeded</strong>: Landlord {formData.contactPhone} has used their 25 free uploads. Standard listing fees apply for this property (3 months validity).
                                </div>
                            )
                        )}

                        <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(400px, 1fr))', gap: '32px' }}>
                            {/* Left Column: Property Details */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <div style={{ padding: '16px', background: 'var(--bg-main)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                                    <h3 style={{ fontSize: '1rem', fontWeight: 600, marginBottom: '12px' }}>Landlord Details</h3>
                                    <div className="form-row">
                                        <div className="form-group">
                                            <label>Landlord Name</label>
                                            <input type="text" name="contactName" value={formData.contactName} onChange={handleInputChange} placeholder="e.g. John Doe" required />
                                        </div>
                                        <div className="form-group">
                                            <label>Landlord Phone <span style={{color: '#ef4444'}}>*</span></label>
                                            <input type="tel" name="contactPhone" value={formData.contactPhone} onChange={handleInputChange} placeholder="e.g. +91 98765 43210" required />
                                        </div>
                                    </div>
                                    
                                    <div className="form-group" style={{ marginTop: '16px' }}>
                                        <label>Landlord/Promoter Signature <span style={{color: '#ef4444'}}>*</span></label>
                                        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '8px' }}>Please provide your digital signature below to authorize this property upload.</p>
                                        <SignaturePad onSign={(val) => setFormData(prev => ({ ...prev, signature: val }))} />
                                    </div>

                                    {!isFree && formData.contactPhone && (
                                        <div style={{ marginTop: '12px' }}>
                                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', background: 'rgba(234, 179, 8, 0.1)', padding: '12px', borderRadius: '6px', border: '1px solid #eab308' }}>
                                                <input type="checkbox" name="paymentReceived" checked={formData.paymentReceived} onChange={handleInputChange} style={{ width: '18px', height: '18px' }} />
                                                <span style={{ fontWeight: 600, color: '#b45309' }}>I confirm that payment has been received for this listing.</span>
                                            </label>
                                        </div>
                                    )}
                                </div>

                                <div className="form-group">
                                    <label>Property Category</label>
                                    <select name="category" value={formData.category} onChange={handleInputChange} required>
                                        <option value="rental_house">Rental House</option>
                                        <option value="pg">PG Accommodation</option>
                                        <option value="room">Room</option>
                                        <option value="bogithu">Bogithu (Lease)</option>
                                    </select>
                                </div>
                                <div className="form-group">
                                    <label>Property Title</label>
                                    <input type="text" name="title" value={formData.title} onChange={handleInputChange} placeholder="e.g. 2BHK House in Main City" required />
                                </div>
                                
                                {formData.category === 'bogithu' ? (
                                    <div className="form-row">
                                        <div className="form-group"><label>Bulk Amount (₹)</label><input type="number" name="bogithuAmount" value={formData.bogithuAmount} onChange={handleInputChange} required /></div>
                                        <div className="form-group"><label>Duration (Years)</label><input type="number" name="bogithuYears" value={formData.bogithuYears} onChange={handleInputChange} required /></div>
                                    </div>
                                ) : (
                                    <div className="form-group"><label>Monthly Rent (₹)</label><input type="number" name="rentAmount" value={formData.rentAmount} onChange={handleInputChange} required /></div>
                                )}
                                
                                <div className="form-group"><label>Description</label><textarea name="description" value={formData.description} onChange={handleInputChange} rows="4" required style={{ resize: 'vertical' }} /></div>
                            </div>

                            {/* Right Column: Location & Map */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <div className="form-group">
                                    <label>City / Area / District</label>
                                    <input type="text" name="location" value={formData.location} onChange={handleInputChange} placeholder="e.g. Erode" required />
                                </div>
                                <div className="form-row">
                                    <div className="form-group">
                                        <label>Street Address</label>
                                        <input type="text" name="street" value={formData.street} onChange={handleInputChange} placeholder="e.g. 15th Cross, Main Road" />
                                    </div>
                                    <div className="form-group">
                                        <label>Landmark</label>
                                        <input type="text" name="landmark" value={formData.landmark} onChange={handleInputChange} placeholder="e.g. Near Apollo Hospital" />
                                    </div>
                                    <div className="form-group">
                                        <label>Pincode</label>
                                        <input type="text" name="pincode" value={formData.pincode} onChange={handleInputChange} placeholder="e.g. 638056" />
                                    </div>
                                </div>
                                <div className="form-group">
                                    <label>Location Privacy</label>
                                    <select name="locationPrivacy" value={formData.locationPrivacy} onChange={handleInputChange} required>
                                        <option value="exact">Share Exact Address (Street, Pincode & Map Pin)</option>
                                        <option value="approximate">Share Approximate Location (Hide Street, offset map pin)</option>
                                    </select>
                                </div>
                                
                                <div className="form-group" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                                    <label>Pin Location on Map (Required)</label>
                                    <div style={{ marginBottom: '12px' }}>
                                        {isLoaded && (
                                            <StandaloneSearchBox
                                                onLoad={onSearchBoxLoad}
                                                onPlacesChanged={onPlacesChanged}
                                            >
                                                <input
                                                    type="text"
                                                    placeholder="Search location to pin..."
                                                    style={{
                                                        boxSizing: 'border-box',
                                                        border: '1px solid var(--border-color)',
                                                        width: '100%',
                                                        height: '42px',
                                                        padding: '0 16px',
                                                        borderRadius: 'var(--radius-md)',
                                                        fontSize: '14px',
                                                        outline: 'none',
                                                        background: 'var(--bg-main)',
                                                        color: 'var(--text-primary)'
                                                    }}
                                                />
                                            </StandaloneSearchBox>
                                        )}
                                    </div>
                                    <div style={{ minHeight: '300px', flex: 1, width: '100%', borderRadius: 'var(--radius-md)', overflow: 'hidden', border: '1px solid var(--border-color)', position: 'relative' }}>
                                        {isLoaded ? (
                                            <GoogleMap
                                                mapContainerStyle={{ width: '100%', height: '100%' }}
                                                center={mapCenter}
                                                zoom={mapZoom}
                                                options={{
                                                    mapTypeControl: false,
                                                    streetViewControl: false,
                                                    fullscreenControl: false
                                                }}
                                                onClick={(e) => {
                                                    setFormData(prev => ({
                                                        ...prev,
                                                        lat: e.latLng.lat(),
                                                        lng: e.latLng.lng()
                                                    }));
                                                }}
                                            >
                                                <button 
                                                    type="button" 
                                                    onClick={handleCurrentLocation}
                                                    style={{
                                                        position: 'absolute',
                                                        right: '10px',
                                                        top: '10px',
                                                        background: 'white',
                                                        border: '1px solid #ccc',
                                                        borderRadius: '4px',
                                                        padding: '8px',
                                                        boxShadow: '0 2px 6px rgba(0,0,0,0.3)',
                                                        cursor: 'pointer',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        color: 'var(--primary)',
                                                        zIndex: 5
                                                    }}
                                                    title="Use Current Location"
                                                >
                                                    <MapPin size={20} />
                                                </button>
                                                {formData.lat && formData.lng && (
                                                    <Marker position={{ lat: formData.lat, lng: formData.lng }} />
                                                )}
                                            </GoogleMap>
                                        ) : (
                                            <div style={{ padding: '20px', color: 'var(--text-secondary)' }}>Loading Map...</div>
                                        )}
                                    </div>
                                    {!formData.lat && <span style={{ fontSize: '0.8rem', color: '#ef4444', marginTop: '4px' }}>Please click on the map to drop a pin.</span>}
                                </div>
                                <div className="form-group">
                                    <label>Property Images & Videos</label>
                                    <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'center' }}>
                                        {formData.media.map((item, idx) => (
                                            <div key={idx} style={{ position: 'relative', width: '80px', height: '80px', borderRadius: '8px', overflow: 'hidden', border: '1px solid var(--border-color)', background: '#000' }}>
                                                {item.type === 'video' ? (
                                                    <video src={item.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                ) : (
                                                    <img src={item.url} alt="upload" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                )}
                                                <button type="button" onClick={() => removeMedia(idx)} style={{ position: 'absolute', top: 2, right: 2, background: 'rgba(239, 68, 68, 0.9)', color: 'white', border: 'none', borderRadius: '50%', width: 20, height: 20, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '12px' }}>&times;</button>
                                            </div>
                                        ))}
                                        
                                        <label style={{ width: '80px', height: '80px', borderRadius: '8px', border: '2px dashed var(--primary)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: 'var(--primary)', background: 'var(--bg-main)' }}>
                                            <PlusCircle size={20} />
                                            <span style={{ fontSize: '0.7rem', marginTop: '4px' }}>Add Media</span>
                                            <input type="file" multiple accept="image/*,video/*" onChange={handleFileUpload} style={{ display: 'none' }} disabled={uploading} />
                                        </label>
                                        {uploading && <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Uploading...</span>}
                                    </div>
                                </div>
                                <button type="submit" className="btn-primary" style={{ marginTop: 'auto', padding: '14px', fontSize: '1.1rem' }} disabled={uploading}>
                                    {uploading ? 'Uploading...' : 'Post Property to Map'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}
                {activeTab === 'list' && (
                    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
                        <h2 style={{ marginBottom: '24px', fontSize: '1.5rem', fontWeight: 700 }}>All Properties (Staff View)</h2>
                        {myProperties.length === 0 ? (
                            <div className="empty-selection-state" style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-lg)' }}>
                                <List size={48} opacity={0.5} />
                                <p>No properties have been posted yet.</p>
                                <button className="btn-primary" onClick={() => setActiveTab('post')} style={{ marginTop: '16px' }}>Post Now</button>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {myProperties.map(prop => (
                                    <div key={prop.id} style={{ background: 'var(--bg-surface)', padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' }}>
                                                <h3 style={{ fontSize: '1.1rem', fontWeight: 600 }}>{prop.title}</h3>
                                                <span className={`status-indicator status-${prop.category}`}>{prop.category.replace('_', ' ')}</span>
                                                <span className="status-indicator" style={{ background: 'rgba(255,255,255,0.1)' }}>{prop.status.replace('_', ' ')}</span>
                                                {!prop.isFreeUpload && (
                                                    <span className="status-indicator" style={{ background: 'rgba(234, 179, 8, 0.2)', color: '#b45309' }}>PAID</span>
                                                )}
                                            </div>
                                            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '12px' }}>
                                                {prop.locationPrivacy === 'exact' ? [prop.street, prop.landmark, prop.location, prop.pincode].filter(Boolean).join(", ") : [prop.location, prop.pincode].filter(Boolean).join(", ")}
                                            </p>
                                            <div style={{ display: 'flex', gap: '16px', fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '8px', background: 'var(--bg-main)', padding: '8px', borderRadius: '4px', alignItems: 'center' }}>
                                                <div><strong>Landlord:</strong> {prop.contactName}</div>
                                                <div><strong>Phone:</strong> {prop.contactPhone}</div>
                                                <div><strong>Added:</strong> {new Date(prop.createdAt).toLocaleDateString()}</div>
                                                {prop.signature && (
                                                    <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                        <strong>Signature:</strong>
                                                        <img src={prop.signature} alt="Landlord Signature" style={{ height: '30px', background: '#fff', borderRadius: '4px', padding: '2px' }} />
                                                    </div>
                                                )}
                                            </div>
                                            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--primary)' }}>
                                                {prop.category === 'bogithu' ? `₹${Number(prop.bogithuAmount).toLocaleString('en-IN')} for ${prop.bogithuYears} Years` : `₹${Number(prop.rentAmount).toLocaleString('en-IN')} / month`}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
                {activeTab === 'inquiries' && (
                    <div style={{ maxWidth: '800px', margin: '0 auto' }}>
                        <h2 style={{ marginBottom: '24px', fontSize: '1.5rem', fontWeight: 700 }}>All Inquiries (Staff View)</h2>
                        {myInquiries.length === 0 ? (
                            <div className="empty-selection-state" style={{ background: 'var(--bg-surface)', borderRadius: 'var(--radius-lg)' }}>
                                <MessageSquare size={48} opacity={0.5} />
                                <p>No inquiries yet.</p>
                            </div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                {myInquiries.map(inq => {
                                    const property = myProperties.find(p => p.id === inq.listingId);
                                    return (
                                        <div key={inq.id} style={{ background: 'var(--bg-surface)', padding: '20px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                                                <div>
                                                    <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 4px 0' }}>{inq.userName}</h3>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--primary)', fontWeight: 500 }}>
                                                        <Phone size={14} /> {inq.userPhone}
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                                                    <Calendar size={12} /> {new Date(inq.createdAt).toLocaleDateString()}
                                                </div>
                                            </div>
                                            
                                            {inq.userAddress && (
                                                <div style={{ padding: '12px', background: 'var(--bg-main)', borderRadius: '6px', fontSize: '0.9rem', color: 'var(--text-secondary)', marginBottom: '12px', fontStyle: 'italic' }}>
                                                    "{inq.userAddress}"
                                                </div>
                                            )}
                                            
                                            {property ? (
                                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-color)', paddingTop: '12px', display: 'flex', justifyContent: 'space-between' }}>
                                                    <span><strong>Inquiry for:</strong> {property.title} - {property.location}</span>
                                                    <span><strong>Landlord Phone:</strong> {property.contactPhone}</span>
                                                </div>
                                            ) : (
                                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', borderTop: '1px solid var(--border-color)', paddingTop: '12px' }}>
                                                    <strong>Inquiry for:</strong> Unknown Property
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
