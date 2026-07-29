import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { 
    Home, 
    Map, 
    MapPin, 
    Sliders, 
    User, 
    Search, 
    ChevronRight, 
    ChevronLeft,
    ClipboardCheck, 
    ArrowLeft, 
    Phone, 
    Mail, 
    CreditCard, 
    CheckCircle, 
    HelpCircle, 
    Ticket, 
    Info, 
    LayoutGrid, 
    Calendar, 
    Filter, 
    Percent, 
    ArrowRight, 
    ShieldCheck, 
    Building2,
    LogOut,
    Video,
    X,
    Heart,
    Users,
    FileText
} from 'lucide-react';
import MapWorkspace from './MapWorkspace';
import GlobalMap from './GlobalMap';
import { useJsApiLoader, StandaloneSearchBox } from '@react-google-maps/api';
import { saveFullDatabase } from '../utils/api';
import { auth } from '../utils/firebase';
import { onAuthStateChanged, signInWithPopup, GoogleAuthProvider, signOut } from 'firebase/auth';

const GOOGLE_MAPS_API_KEY = "AIzaSyDU7d-rl_p88O4tel70xd5UKPA3x8n5foU";
const libraries = ['places', 'drawing', 'geometry'];

export default function UserPortal({ 
    database, 
    setDatabase, 
    showToast,
    theme,
    setRole
}) {
    const { isLoaded } = useJsApiLoader({
        id: 'google-map-script',
        googleMapsApiKey: GOOGLE_MAPS_API_KEY,
        libraries: libraries
    });

    const [allLocations, setAllLocations] = useState([]);
    const [userSearchCoords, setUserSearchCoords] = useState(null);
    const [focusedLocation, setFocusedLocation] = useState(null);
    const [userSearchText, setUserSearchText] = useState("");
    const [searchBox, setSearchBox] = useState(null);
    const [contactModalOpen, setContactModalOpen] = useState(false);
    const [selectedContactListing, setSelectedContactListing] = useState(null);
    const [contactForm, setContactForm] = useState({ name: '', phone: '', address: '' });
    const [isSending, setIsSending] = useState(false);
    const [isDirectoryOpen, setIsDirectoryOpen] = useState(true);
    const [expandedDistricts, setExpandedDistricts] = useState({});

    const toggleDistrict = (districtName) => {
        setExpandedDistricts(prev => ({
            ...prev,
            [districtName]: !prev[districtName]
        }));
    };

    const handleSendInquiry = async () => {
        if (!contactForm.name || !contactForm.phone) {
            showToast('Name and Phone are required', 'error');
            return;
        }
        setIsSending(true);
        
        const newInquiry = {
            id: 'inq_' + Date.now().toString(36),
            listingId: selectedContactListing.id,
            userName: contactForm.name,
            userPhone: contactForm.phone,
            userAddress: contactForm.address,
            createdAt: new Date().toISOString()
        };
        
        const updatedDatabase = {
            ...database,
            inquiries: [...(database.inquiries || []), newInquiry]
        };
        
        setDatabase(updatedDatabase);
        
        try {
            await saveFullDatabase(updatedDatabase);
            showToast('Inquiry sent successfully to the owner!', 'success');
            setContactModalOpen(false);
            setContactForm({ name: '', phone: '', address: '' });
        } catch (err) {
            console.error(err);
            showToast('Failed to send inquiry', 'error');
            // Revert state on failure
            setDatabase(database);
        } finally {
            setIsSending(false);
        }
    };

    const calculateDistance = (lat1, lon1, lat2, lon2) => {
        const R = 6371; // km
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        return R * c;
    };

    const geocodeAddress = async (address, layout) => {
        try {
            const response = await fetch(`https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${GOOGLE_MAPS_API_KEY}`);
            const data = await response.json();
            if (data.results && data.results.length > 0) {
                const { lat, lng } = data.results[0].geometry.location;
                return { ...layout, lat, lng };
            }
            return null;
        } catch (error) {
            return null;
        }
    };

    const loadAllLocations = useCallback(async () => {
        if (!database) return;
        let layoutResults = [];
        if (database.layouts) {
            const locPromises = database.layouts.map(async (layout) => {
                if (layout.lat && layout.lng) return layout;
                const parts = [layout.area, layout.district, layout.state].filter(Boolean);
                const address = parts.join(", ");
                if (!address) return null;
                return await geocodeAddress(address, layout);
            });
            layoutResults = await Promise.all(locPromises);
        }
        const ownerResults = (database.ownerListings || []).map(listing => {
            if (listing.lat && listing.lng) {
                let lat = listing.lat;
                let lng = listing.lng;
                if (listing.locationPrivacy === 'approximate') {
                    // deterministic jitter based on ID
                    const jitter = 0.002;
                    const seed = listing.id ? listing.id.charCodeAt(listing.id.length - 1) : 0;
                    lat += (seed % 2 === 0 ? jitter : -jitter);
                    lng += (seed % 3 === 0 ? jitter : -jitter);
                }
                
                let displayAddress = listing.location || '';
                if (listing.locationPrivacy === 'exact') {
                    displayAddress = [listing.street, listing.landmark, listing.location, listing.pincode].filter(Boolean).join(", ");
                } else {
                    displayAddress = [listing.location, listing.pincode].filter(Boolean).join(", ");
                }

                return {
                    ...listing,
                    lat,
                    lng,
                    isOwnerListing: true,
                    name: listing.title || 'Property',
                    area: displayAddress,
                    displayAddress,
                    district: listing.location ? listing.location.trim() : 'Unknown',
                    state: 'Tamil Nadu'
                };
            }
            return null;
        });
        setAllLocations([...layoutResults, ...ownerResults].filter(loc => loc !== null));
    }, [database]);

    useEffect(() => {
        loadAllLocations();
    }, [loadAllLocations]);

    const onSearchBoxLoad = ref => setSearchBox(ref);
    const onPlacesChanged = () => {
        if (searchBox) {
            const places = searchBox.getPlaces();
            if (places && places.length > 0) {
                const place = places[0];
                if (place.geometry && place.geometry.location) {
                    setUserSearchCoords({
                        lat: place.geometry.location.lat(),
                        lng: place.geometry.location.lng()
                    });
                }
            }
        }
    };

    const handleCurrentLocation = () => {
        if ("geolocation" in navigator) {
            navigator.geolocation.getCurrentPosition(
                (position) => {
                    setUserSearchCoords({
                        lat: position.coords.latitude,
                        lng: position.coords.longitude
                    });
                    setUserSearchText("My Location");
                },
                (error) => {
                    showToast("Could not get your location", "error");
                }
            );
        } else {
            showToast("Geolocation is not supported by your browser", "warning");
        }
    };

    const clearSearch = () => {
        setUserSearchCoords(null);
        setUserSearchText("");
    };

    const filteredLocations = useMemo(() => {
        if (!userSearchCoords) return allLocations;
        return allLocations.map(loc => ({
            ...loc,
            distance: calculateDistance(userSearchCoords.lat, userSearchCoords.lng, loc.lat, loc.lng)
        })).filter(loc => loc.distance <= 10).sort((a, b) => a.distance - b.distance);
    }, [allLocations, userSearchCoords]);

    const [drawnFilteredLocations, setDrawnFilteredLocations] = useState(null);
    const [clearBoundaryTrigger, setClearBoundaryTrigger] = useState(0);
    const displayLocations = drawnFilteredLocations || filteredLocations;

    const [activeTab, setActiveTab] = useState(() => {
        return localStorage.getItem("property_docs_user_active_tab") || "home";
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_active_tab", activeTab);
    }, [activeTab]);

    const [selectedLocation, setSelectedLocation] = useState(() => {
        const saved = localStorage.getItem("property_docs_user_selected_location");
        if (saved) {
            try { return JSON.parse(saved); } catch(e) {}
        }
        return {
            state: 'Tamil Nadu',
            district: 'Erode',
            layoutId: ''
        };
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_selected_location", JSON.stringify(selectedLocation));
    }, [selectedLocation]);

    const [isExploring, setIsExploring] = useState(() => {
        return localStorage.getItem("property_docs_user_is_exploring") === "true";
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_is_exploring", isExploring ? "true" : "false");
    }, [isExploring]);

    const [userSelectedPlotId, setUserSelectedPlotId] = useState(null);
    const [bookingSuccess, setBookingSuccess] = useState(null);
    const [activeVideo, setActiveVideo] = useState(0);
    const [videoDistrictFilter, setVideoDistrictFilter] = useState('All');

    const ownerDistricts = useMemo(() => {
        if (!database.ownerListings) return [];
        const dists = database.ownerListings.map(l => l.location).filter(Boolean);
        return [...new Set(dists)];
    }, [database.ownerListings]);

    const promoVideos = useMemo(() => {
        let defaultVideos = database.videos || [];
        if (videoDistrictFilter === 'All') return defaultVideos;

        const listings = (database.ownerListings || []).filter(l => l.location === videoDistrictFilter);
        const districtVideos = [];
        
        listings.forEach(l => {
            const vids = (l.media || []).filter(m => m.type === 'video');
            vids.forEach((v, idx) => {
                districtVideos.push({
                    id: `${l.id}_video_${idx}`,
                    url: v.url,
                    title: l.title,
                    description: l.description,
                    tag: l.category ? l.category.toUpperCase().replace('_', ' ') : 'PROPERTY',
                    duration: '0:30'
                });
            });
        });

        return districtVideos.length > 0 ? districtVideos : defaultVideos;
    }, [database.videos, database.ownerListings, videoDistrictFilter]);

    // Safely clamp active video index if playlist updates
    useEffect(() => {
        if (promoVideos.length > 0 && activeVideo >= promoVideos.length) {
            setActiveVideo(0);
        }
    }, [promoVideos, activeVideo]);

    // Reset selected plot when navigating away, switching tabs, or changing layouts
    useEffect(() => {
        setUserSelectedPlotId(null);
        setBookingSuccess(null);
    }, [activeTab, isExploring, selectedLocation.layoutId]);

    const systemSettings = useMemo(() => {
        return database.settings || {
            bookingAdvance: 50000,
            supportPhone: "+91 98765 43210",
            supportEmail: "support@propertydocsdevelopers.in",
            officeAddress: "Property Docs Plaza, Highway Road, Vijayamangalam, Erode, Tamil Nadu - 638056"
        };
    }, [database.settings]);

    const [searchQuery, setSearchQuery] = useState('');
    const [filterCategory, setFilterCategory] = useState('all'); // 'all', 'available', 'premium'
    const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
        return localStorage.getItem("property_docs_user_sidebar_collapsed") === "true";
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_sidebar_collapsed", sidebarCollapsed ? "true" : "false");
    }, [sidebarCollapsed]);

    const [layers, setLayers] = useState(() => {
        const saved = localStorage.getItem("property_docs_user_layers");
        if (saved) {
            try { return JSON.parse(saved); } catch(e) {}
        }
        return { labels: true, roads: true, grids: false, statusColors: true };
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_layers", JSON.stringify(layers));
    }, [layers]);

    const [currentTool, setCurrentTool] = useState(() => {
        return localStorage.getItem("property_docs_user_current_tool") || "select";
    });
    useEffect(() => {
        localStorage.setItem("property_docs_user_current_tool", currentTool);
    }, [currentTool]);

    const [isLocked, setIsLocked] = useState(true);

    // User Booking form states
    const [bookingForm, setBookingForm] = useState({
        name: '',
        phone: '',
        email: '',
        advanceAmount: systemSettings.bookingAdvance,
        paymentMethod: 'upi'
    });

    // Firebase Auth State
    const [authUser, setAuthUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);

    // Profile Lookup state
    const [searchPhone, setSearchPhone] = useState('');
    const [activeUserPhone, setActiveUserPhone] = useState('');
    const [activeUserNameState, setActiveUserNameState] = useState('');

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
            setAuthUser(currentUser);
            if (currentUser) {
                setActiveUserPhone(currentUser.phoneNumber || '');
                setActiveUserNameState(currentUser.displayName || currentUser.email || '');
                
                // Sync user to database
                setDatabase(prev => {
                    const existingUser = (prev.users || []).find(u => u.uid === currentUser.uid);
                    if (!existingUser) {
                        const newUser = {
                            uid: currentUser.uid,
                            email: currentUser.email,
                            displayName: currentUser.displayName,
                            photoURL: currentUser.photoURL,
                            phone: currentUser.phoneNumber || '',
                            createdAt: new Date().toISOString()
                        };
                        const updated = { ...prev, users: [...(prev.users || []), newUser] };
                        saveFullDatabase(updated).catch(console.error);
                        return updated;
                    }
                    return prev;
                });
            } else {
                setActiveUserPhone('');
                setActiveUserNameState('');
            }
            setAuthLoading(false);
        });
        return unsubscribe;
    }, [setDatabase]);

    const handleGoogleLogin = async () => {
        try {
            const provider = new GoogleAuthProvider();
            await signInWithPopup(auth, provider);
            showToast("Successfully logged in!", "success");
        } catch (error) {
            showToast("Login failed.", "error");
        }
    };

    const isFavorite = (listingId) => {
        if (!authUser || !database.userFavorites) return false;
        return database.userFavorites.some(f => f.userUid === authUser.uid && f.listingId === listingId);
    };

    const toggleFavorite = async (listingId) => {
        if (!authUser) return;
        
        let newFavorites = [...(database.userFavorites || [])];
        const exists = newFavorites.some(f => f.userUid === authUser.uid && f.listingId === listingId);
        
        if (exists) {
            newFavorites = newFavorites.filter(f => !(f.userUid === authUser.uid && f.listingId === listingId));
        } else {
            newFavorites.push({ userUid: authUser.uid, listingId, createdAt: new Date().toISOString() });
        }
        
        const updatedDb = { ...database, userFavorites: newFavorites };
        setDatabase(updatedDb);
        try {
            await saveFullDatabase(updatedDb);
            showToast(exists ? "Removed from favorites" : "Added to favorites", "success");
        } catch(e) {
            showToast("Failed to update favorites", "error");
            setDatabase(database);
        }
    };

    // Keep state / district dropdowns valid
    const uniqueStates = useMemo(() => {
        const states = database.layouts.map(l => l.state || "Tamil Nadu");
        return [...new Set(states)];
    }, [database.layouts]);

    const uniqueDistricts = useMemo(() => {
        const districts = database.layouts
            .filter(l => (l.state || "Tamil Nadu") === selectedLocation.state)
            .map(l => l.district || "Erode");
        return [...new Set(districts)];
    }, [database.layouts, selectedLocation.state]);

    const matchingLayouts = useMemo(() => {
        return database.layouts.filter(l => 
            (l.state || "Tamil Nadu") === selectedLocation.state &&
            (l.district || "Erode") === selectedLocation.district
        );
    }, [database.layouts, selectedLocation.state, selectedLocation.district]);

    // Handle dropdown transitions
    const handleStateChange = (stateName) => {
        const districts = database.layouts
            .filter(l => (l.state || "Tamil Nadu") === stateName)
            .map(l => l.district || "Erode");
        const nextDistrict = districts[0] || "";
        
        setSelectedLocation({
            state: stateName,
            district: nextDistrict,
            layoutId: ''
        });
    };

    // Auto select first matching layout when location inputs change
    useEffect(() => {
        if (matchingLayouts.length > 0 && !selectedLocation.layoutId) {
            setSelectedLocation(prev => ({ ...prev, layoutId: matchingLayouts[0].id }));
        }
    }, [matchingLayouts, selectedLocation.layoutId]);

    const activeLayout = useMemo(() => {
        return database.layouts.find(l => l.id === selectedLocation.layoutId) || database.layouts[0];
    }, [database.layouts, selectedLocation.layoutId]);

    const setMapData = useCallback((newDataOrFunc) => {
        setDatabase(prevDb => {
            const targetId = selectedLocation.layoutId || (prevDb.layouts[0] && prevDb.layouts[0].id);
            if (!targetId) return prevDb;
            
            const newLayouts = prevDb.layouts.map(l => {
                if (l.id === targetId) {
                    const updated = typeof newDataOrFunc === 'function' ? newDataOrFunc(l) : newDataOrFunc;
                    return { ...l, ...updated };
                }
                return l;
            });
            return {
                ...prevDb,
                layouts: newLayouts
            };
        });
    }, [selectedLocation.layoutId, setDatabase]);

    const plotsCount = useMemo(() => {
        if (!activeLayout) return { total: 0, available: 0, reserved: 0, sold: 0, premium: 0, rentals: 0 };
        const plots = activeLayout.plots.filter(p => !p.classification || p.classification === 'plot');
        const rentals = activeLayout.plots.filter(p => ['rental_house', 'pg', 'room', 'bogithu'].includes(p.classification));
        return {
            total: plots.length + rentals.length,
            available: plots.filter(p => p.status === 'available').length,
            reserved: plots.filter(p => p.status === 'reserved').length,
            sold: plots.filter(p => p.status === 'sold').length,
            premium: plots.filter(p => p.status === 'premium').length,
            rentals: rentals.length
        };
    }, [activeLayout]);

    // Overall global stats for counts
    const globalStats = useMemo(() => {
        let total = 0, available = 0, sold = 0;
        database.layouts.forEach(l => {
            const plots = l.plots.filter(p => !p.classification || p.classification === 'plot');
            total += plots.length;
            available += plots.filter(p => p.status === 'available' || p.status === 'premium').length;
            sold += plots.filter(p => p.status === 'sold' || p.status === 'reserved').length;
        });
        return { total, available, sold };
    }, [database.layouts]);

    const selectedPlot = useMemo(() => {
        if (!userSelectedPlotId || !activeLayout) return null;
        return activeLayout.plots.find(p => p.id === userSelectedPlotId);
    }, [userSelectedPlotId, activeLayout]);

    // Numerical sort and search filter for plots in sidebar
    const filteredPlots = useMemo(() => {
        if (!activeLayout || !activeLayout.plots) return [];
        return activeLayout.plots
            .filter(p => {
                const cls = p.classification || 'plot';
                if (filterCategory === 'rentals') return ['rental_house', 'pg', 'room', 'bogithu'].includes(cls);
                if (filterCategory === 'available' || filterCategory === 'premium') return cls === 'plot';
                return ['plot', 'rental_house', 'pg', 'room', 'bogithu'].includes(cls); // 'all' includes plots + rentals
            })
            .filter(p => {
                if (filterCategory === 'available') return p.status === 'available';
                if (filterCategory === 'premium') return p.status === 'premium';
                return true;
            })
            .filter(p => {
                if (!searchQuery.trim()) return true;
                return p.id.toLowerCase().includes(searchQuery.toLowerCase().trim());
            })
            .sort((a, b) => {
                const numA = parseInt(a.id.replace(/\D/g, ''), 10);
                const numB = parseInt(b.id.replace(/\D/g, ''), 10);
                if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
                if (!isNaN(numA)) return -1;
                if (!isNaN(numB)) return 1;
                return a.id.localeCompare(b.id);
            });
    }, [activeLayout, filterCategory, searchQuery]);

    // Unified plot selection callback
    const handleSelectPlot = useCallback((id) => {
        if (id) {
            const plot = activeLayout.plots.find(p => p.id === id);
            if (plot) {
                if (filterCategory === 'available' && plot.status !== 'available') {
                    showToast("Plot is not Available. Filter is set to Available Only.", "warning");
                    return;
                }
                if (filterCategory === 'premium' && plot.status !== 'premium') {
                    showToast("Plot is not Premium. Filter is set to Premium Only.", "warning");
                    return;
                }
            }
        }
        setUserSelectedPlotId(id);
        setBookingSuccess(null);
    }, [activeLayout, filterCategory, showToast]);

    // Handle plot booking submission
    const handleBookPlot = (e) => {
        e.preventDefault();
        if (!selectedPlot || !activeLayout) return;

        const bookingId = `BK-${Date.now()}`;
        const newBooking = {
            id: bookingId,
            layoutId: activeLayout.id,
            layoutName: activeLayout.name,
            plotId: selectedPlot.id,
            customerName: bookingForm.name.trim(),
            customerPhone: bookingForm.phone.trim(),
            customerEmail: bookingForm.email.trim(),
            amountPaid: parseFloat(bookingForm.advanceAmount) || systemSettings.bookingAdvance,
            date: new Date().toISOString(),
            status: 'pending' // pending approval from admin
        };

        // Update database: add booking record and set plot status to reserved
        setDatabase(prev => {
            const newBookings = [...(prev.bookings || []), newBooking];
            const newLayouts = prev.layouts.map(l => {
                if (l.id === activeLayout.id) {
                    return {
                        ...l,
                        plots: l.plots.map(p => {
                            if (p.id === selectedPlot.id) {
                                return { ...p, status: 'reserved' };
                            }
                            return p;
                        })
                    };
                }
                return l;
            });
            return {
                ...prev,
                layouts: newLayouts,
                bookings: newBookings
            };
        });

        // Set active user session
        localStorage.setItem('property_docs_user_session_phone', newBooking.customerPhone);
        localStorage.setItem('property_docs_user_session_name', newBooking.customerName);
        setActiveUserPhone(newBooking.customerPhone);
        setActiveUserNameState(newBooking.customerName);

        setBookingSuccess(newBooking);
        showToast(`Plot ${selectedPlot.id} successfully reserved! Booking ID: ${bookingId}`, "success");
        
        // Reset form
        setBookingForm({
            name: '',
            phone: '',
            email: '',
            advanceAmount: systemSettings.bookingAdvance,
            paymentMethod: 'upi'
        });
    };

    const normalizePhone = (phone) => {
        if (!phone) return "";
        const digits = phone.replace(/\D/g, '');
        return digits.slice(-10);
    };

    // Filter bookings matching active user
    const userBookings = useMemo(() => {
        if (!activeUserPhone) return [];
        const target = normalizePhone(activeUserPhone);
        if (!target) return [];
        return (database.bookings || []).filter(b => normalizePhone(b.customerPhone) === target);
    }, [database.bookings, activeUserPhone]);

    const activeUserName = useMemo(() => {
        if (activeUserNameState) return activeUserNameState;
        if (userBookings.length > 0) {
            // Find the latest name used
            const sorted = [...userBookings].sort((a, b) => b.date.localeCompare(a.date));
            return sorted[0].customerName;
        }
        return '';
    }, [activeUserNameState, userBookings]);

    const handleSearchBookingsByPhone = (e) => {
        e.preventDefault();
        const trimmedPhone = searchPhone.trim();
        if (!trimmedPhone) return;
        localStorage.setItem('property_docs_user_session_phone', trimmedPhone);
        setActiveUserPhone(trimmedPhone);

        // Auto-extract name if bookings match (normalized last 10 digits)
        const target = normalizePhone(trimmedPhone);
        const matchingBookings = (database.bookings || []).filter(b => normalizePhone(b.customerPhone) === target);
        if (matchingBookings.length > 0) {
            const sorted = [...matchingBookings].sort((a, b) => b.date.localeCompare(a.date));
            const name = sorted[0].customerName;
            localStorage.setItem('property_docs_user_session_name', name);
            setActiveUserNameState(name);
        } else {
            localStorage.removeItem('property_docs_user_session_name');
            setActiveUserNameState('');
        }

        showToast(`Found bookings matching ${trimmedPhone}`, "info");
    };

    const handleLogoutSession = async () => {
        try {
            await signOut(auth);
            showToast("Logged out.", "info");
        } catch (error) {
            showToast("Error logging out.", "error");
        }
    };

    const currencyFormatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

    // Switch to layout exploring from home ads
    const handleExploreLayoutFromAd = (layoutId, stateName, districtName) => {
        setSelectedLocation({
            state: stateName,
            district: districtName,
            layoutId: layoutId
        });
        setIsExploring(true);
        setActiveTab('layouts');
        setUserSelectedPlotId(null);
        setBookingSuccess(null);
    };

    return (
        <div className="user-portal-container" style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden', background: 'var(--bg-main)' }}>
            
            {/* Blurry Glassmorphic Consumer Navbar */}
            <nav className="user-navbar" style={{
                height: '64px',
                background: 'var(--bg-panel)',
                borderBottom: '1px solid var(--border-color)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0 24px',
                backdropFilter: 'blur(16px)',
                zIndex: 100,
                flexShrink: 0
            }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }} onClick={() => setActiveTab('home')}>
                        <div style={{ width: '32px', height: '32px', borderRadius: '50%', overflow: 'hidden', border: '1px solid var(--primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#ffffff' }}>
                            <img src="/logo.jpg" alt="Property Docs Logo" style={{ width: '100%', height: '100%', objectFit: 'contain', padding: '2px' }} />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '0.5px', lineHeight: '1.2' }}>Property Docs PORTAL</span>
                                <span style={{ fontSize: '0.58rem', background: 'rgba(99, 102, 241, 0.15)', color: 'var(--primary)', padding: '1px 4px', borderRadius: '3px', fontWeight: 600 }}>v1.0</span>
                            </div>
                            <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)', fontWeight: 500 }}>Property Docs</span>
                        </div>
                    </div>

                    {/* Nav tabs bar */}
                    <div className="mobile-hide-nav-tabs" style={{ display: 'flex', gap: '4px', marginLeft: '12px' }}>
                        {[
                            { id: 'home', label: 'Home', icon: <Home size={14} /> },
                            { id: 'locations', label: 'Locations', icon: <MapPin size={14} /> },
                            { id: 'favorites', label: 'Favorites', icon: <Heart size={14} /> },
                            { id: 'settings', label: 'Settings', icon: <Sliders size={14} /> },
                        ].map(t => (
                            <button
                                key={t.id}
                                onClick={() => {
                                    setActiveTab(t.id);
                                    if (t.id !== 'layouts') {
                                        setIsExploring(false);
                                    }
                                }}
                                className={`user-nav-item ${activeTab === t.id ? 'active' : ''}`}
                                style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                    padding: '8px 14px',
                                    borderRadius: '30px',
                                    border: 'none',
                                    fontSize: '0.78rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    transition: 'all 0.2s ease',
                                    background: activeTab === t.id ? 'var(--primary)' : 'transparent',
                                    color: activeTab === t.id ? '#ffffff' : 'var(--text-secondary)'
                                }}
                            >
                                {t.icon}
                                <span>{t.label}</span>
                            </button>
                        ))}
                    </div>
                </div>

                <div className="mobile-hide-session" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    {authUser ? (
                        <div style={{ 
                            display: 'flex', 
                            alignItems: 'center', 
                            gap: '10px', 
                            padding: '8px 16px', 
                            background: 'var(--bg-input)', 
                            border: '1px solid var(--border-color)', 
                            borderRadius: '30px', 
                            fontSize: '0.8rem', 
                            fontWeight: 600,
                            boxShadow: '0 2px 8px rgba(0,0,0,0.1)'
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-primary)' }}>
                                <img src={authUser.photoURL || '/default-avatar.png'} alt="User" style={{ width: '20px', height: '20px', borderRadius: '50%' }} onError={(e) => { e.target.onerror = null; e.target.src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='gray'><path d='M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z'/></svg>" }}/>
                                <span>{activeUserNameState || activeUserPhone || authUser.email}</span>
                            </div>
                            <div style={{ width: '1px', height: '14px', background: 'var(--border-color)' }} />
                            <button 
                                onClick={handleLogoutSession} 
                                style={{ 
                                    border: 'none', 
                                    background: 'transparent', 
                                    color: '#ef4444', 
                                    cursor: 'pointer', 
                                    display: 'flex', 
                                    alignItems: 'center', 
                                    padding: 0,
                                    transition: 'transform 0.2s ease'
                                }} 
                                title="Log out session"
                                className="logout-hover-effect"
                            >
                                <LogOut size={14} />
                            </button>
                        </div>
                    ) : (
                        <button 
                            onClick={handleGoogleLogin}
                            className="btn-primary"
                            style={{ padding: '8px 16px', borderRadius: '30px', fontSize: '0.8rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}
                        >
                            <svg width="14" height="14" viewBox="0 0 24 24">
                                <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                                <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                                <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                                <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                            </svg>
                            Log in / Sign up
                        </button>
                    )}
                </div>
            </nav>

            {/* Content Tabs Workspace */}
            <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                
                {/* 1. HOME TAB */}
                {activeTab === 'home' && (
                    <div style={{ flex: 1, overflowY: 'auto', padding: '40px 24px', display: 'flex', flexDirection: 'column', gap: '40px' }} className="animate-fade-in home-tab-content">
                        
                        {/* Hero Section Banner */}
                        <div className="hero-banner" style={{
                            background: 'linear-gradient(rgba(15, 23, 42, 0.75), rgba(15, 23, 42, 0.85)), url("https://images.unsplash.com/photo-1564013799919-ab600027ffc6?ixlib=rb-4.0.3&auto=format&fit=crop&w=1920&q=80")',
                            backgroundSize: 'cover',
                            backgroundPosition: 'center',
                            border: '1px solid var(--border-color)',
                            borderRadius: 'var(--radius-lg)',
                            padding: '80px 40px',
                            textAlign: 'center',
                            position: 'relative',
                            overflow: 'hidden',
                            boxShadow: '0 10px 30px rgba(0,0,0,0.2)',
                            flexShrink: 0
                        }}>
                            <div style={{ position: 'absolute', top: '-20%', left: '-10%', width: '300px', height: '300px', background: 'var(--primary-glow)', filter: 'blur(100px)', borderRadius: '50%', zIndex: 0 }} />
                            <div style={{ position: 'absolute', bottom: '-20%', right: '-10%', width: '300px', height: '300px', background: 'var(--accent-glow)', filter: 'blur(100px)', borderRadius: '50%', zIndex: 0 }} />

                            <div style={{ position: 'relative', zIndex: 1, maxWidth: '700px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <span style={{ textTransform: 'uppercase', fontSize: '0.75rem', fontWeight: 700, letterSpacing: '2px', color: 'var(--primary)' }}>Welcome to Property Docs</span>
                                <h1 style={{ fontSize: 'clamp(1.8rem, 4vw, 2.6rem)', fontWeight: 800, color: '#ffffff', lineHeight: '1.25' }}>
                                    Comprehensive Property Documentation & Verification Services
                                </h1>
                                <p style={{ fontSize: '0.95rem', color: '#cbd5e1', lineHeight: '1.6' }}>
                                    Ensure your real estate investments are completely secure. We specialize in rigorous title verification, legal documentation, EC checks, and hassle-free registration processes across South India.
                                </p>
                                
                                <div className="hero-cta-row" style={{ display: 'flex', justifyContent: 'center', gap: '12px', marginTop: '12px' }}>
                                    <button 
                                        className="btn-primary" 
                                        onClick={() => window.location.href = "mailto:support@propertydocsdevelopers.in"}
                                        style={{ padding: '12px 24px', borderRadius: '30px', fontSize: '0.88rem', fontWeight: 600, gap: '8px' }}
                                    >
                                        Contact Legal Expert <ArrowRight size={16} />
                                    </button>
                                    <button 
                                        className="btn-secondary" 
                                        onClick={() => setActiveTab('locations')}
                                        style={{ padding: '12px 24px', borderRadius: '30px', fontSize: '0.88rem', fontWeight: 600 }}
                                    >
                                        Browse Verified Locations
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Global Statistics KPIs Row */}
                        <div className="kpi-grid-row" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '20px', flexShrink: 0 }}>
                            <div className="kpi-card" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <div style={{ background: 'rgba(99,102,241,0.1)', color: 'var(--primary)', padding: '12px', borderRadius: '50%' }}>
                                    <ShieldCheck size={24} />
                                </div>
                                <div>
                                    <span style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-primary)', display: 'block' }}>100%</span>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Legal Compliance</span>
                                </div>
                            </div>

                            <div className="kpi-card" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <div style={{ background: 'rgba(16,185,129,0.1)', color: 'var(--color-available)', padding: '12px', borderRadius: '50%' }}>
                                    <ClipboardCheck size={24} />
                                </div>
                                <div>
                                    <span style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-primary)', display: 'block' }}>5,000+</span>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Documents Verified</span>
                                </div>
                            </div>

                            <div className="kpi-card" style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '24px', display: 'flex', alignItems: 'center', gap: '16px' }}>
                                <div style={{ background: 'rgba(239,68,68,0.1)', color: 'var(--color-sold)', padding: '12px', borderRadius: '50%' }}>
                                    <CheckCircle size={24} />
                                </div>
                                <div>
                                    <span style={{ fontSize: '1.6rem', fontWeight: 800, color: 'var(--text-primary)', display: 'block' }}>2,500+</span>
                                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.5px' }}>Satisfied Clients</span>
                                </div>
                            </div>
                        </div>

                        {/* Interactive Project Video Walkthroughs */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', flexShrink: 0 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <div>
                                    <h2 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Video size={18} style={{ color: 'var(--primary)' }} /> Property Docs Informational Guides
                                    </h2>
                                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Watch our comprehensive guides on property registration, patta transfers, and legal verification.</p>
                                </div>
                                {ownerDistricts.length > 0 && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>Filter by District:</span>
                                        <select 
                                            value={videoDistrictFilter}
                                            onChange={e => {
                                                setVideoDistrictFilter(e.target.value);
                                                setActiveVideo(0);
                                            }}
                                            style={{ padding: '8px 16px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-input)', color: 'var(--text-primary)', outline: 'none', cursor: 'pointer', fontWeight: 600 }}
                                        >
                                            <option value="All">All Regions (Default)</option>
                                            {ownerDistricts.map(d => (
                                                <option key={d} value={d}>{d}</option>
                                            ))}
                                        </select>
                                    </div>
                                )}
                            </div>

                            {promoVideos.length > 0 ? (
                                <div className="video-section-grid" style={{ 
                                    display: 'grid', 
                                    gridTemplateColumns: '1.6fr 1fr', 
                                    gap: '24px',
                                    background: 'var(--bg-panel)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--radius-lg)',
                                    padding: '24px',
                                    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                                    overflow: 'hidden'
                                }}>
                                    {/* Left: Active Video Player */}
                                    <div style={{ position: 'relative', aspectRatio: '16/9', background: '#000000', borderRadius: 'var(--radius-md)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                        {promoVideos[activeVideo] && (
                                            <>
                                                <video 
                                                    key={activeVideo}
                                                    src={promoVideos[activeVideo].url}
                                                    controls
                                                    autoPlay
                                                    loop
                                                    muted
                                                    playsInline
                                                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                                />
                                                <span style={{ position: 'absolute', top: '12px', left: '12px', background: 'rgba(0,0,0,0.6)', color: 'var(--primary)', fontSize: '0.68rem', fontWeight: 700, padding: '3px 8px', borderRadius: '10px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                                                    {promoVideos[activeVideo].tag}
                                                </span>
                                            </>
                                        )}
                                    </div>

                                    {/* Right: Playlist / Selection cards */}
                                    <div className="video-playlist-column" style={{ display: 'flex', flexDirection: 'column', gap: '12px', maxHeight: '380px', overflowY: 'auto', paddingRight: '4px' }}>
                                        {promoVideos.map((video, idx) => {
                                            const isActive = idx === activeVideo;
                                            return (
                                                <div 
                                                    key={video.id || idx}
                                                    onClick={() => setActiveVideo(idx)}
                                                    style={{
                                                        padding: '14px',
                                                        background: isActive ? 'var(--primary-glow)' : 'rgba(255,255,255,0.01)',
                                                        border: isActive ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                                                        borderRadius: 'var(--radius-md)',
                                                        cursor: 'pointer',
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: '6px',
                                                        transition: 'all 0.2s ease'
                                                    }}
                                                    className="video-playlist-item"
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <span style={{ fontSize: '0.65rem', textTransform: 'uppercase', color: isActive ? 'var(--primary)' : 'var(--text-muted)', fontWeight: 700 }}>
                                                            {video.tag}
                                                        </span>
                                                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{video.duration}</span>
                                                    </div>
                                                    <h4 style={{ fontSize: '0.88rem', fontWeight: 700, color: '#ffffff' }}>{video.title}</h4>
                                                    <p style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', lineHeight: '1.4', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                        {video.description}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : (
                                <div style={{
                                    background: 'var(--bg-panel)',
                                    border: '1px dashed var(--border-color)',
                                    borderRadius: 'var(--radius-lg)',
                                    padding: '48px 24px',
                                    textAlign: 'center',
                                    color: 'var(--text-muted)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    alignItems: 'center',
                                    gap: '12px'
                                }}>
                                    <Video size={48} style={{ opacity: 0.15 }} />
                                    <p style={{ fontSize: '0.85rem' }}>No promotional drone shots or walkthrough videos configured.</p>
                                </div>
                            )}
                        </div>

                        {/* Our Services */}
                        <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                                <div>
                                    <h2 style={{ fontSize: '1.3rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <ClipboardCheck size={18} style={{ color: 'var(--primary)' }} /> Our Expert Services
                                    </h2>
                                    <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Professional assistance for all your real estate documentation needs.</p>
                                </div>
                            </div>

                            <div className="ads-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '24px' }}>
                                
                                {/* Service 1: Title Verification */}
                                <div className="ad-card" style={{
                                    background: 'linear-gradient(rgba(15,18,25,0.8), rgba(15,18,25,0.95)), url("/blank_layout.png")',
                                    backgroundSize: 'cover',
                                    backgroundPosition: 'center',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--radius-md)',
                                    overflow: 'hidden',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    minHeight: '260px',
                                    boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                                    transition: 'transform 0.3s ease, border-color 0.3s ease'
                                }}>
                                    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ background: '#a3c90e', color: '#000', fontSize: '0.62rem', fontWeight: 800, padding: '3px 8px', borderRadius: '10px', textTransform: 'uppercase' }}>Most Popular</span>
                                            <ShieldCheck size={20} style={{ color: '#a3c90e' }} />
                                        </div>
                                        <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#ffffff', marginTop: '4px' }}>Property Title Verification</h3>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', lineHeight: '1.6' }}>
                                            Thorough 30-year parent document tracing, Encumbrance Certificate (EC) analysis, and legal scrutiny to ensure the property is 100% free of litigations and disputes.
                                        </p>
                                    </div>
                                </div>

                                {/* Service 2: Registration & Patta */}
                                <div className="ad-card" style={{
                                    background: 'linear-gradient(rgba(15,18,25,0.8), rgba(15,18,25,0.95)), url("/blank_layout.png")',
                                    backgroundSize: 'cover',
                                    backgroundPosition: 'bottom',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--radius-md)',
                                    overflow: 'hidden',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    minHeight: '260px',
                                    boxShadow: '0 4px 15px rgba(0,0,0,0.2)',
                                    transition: 'transform 0.3s ease, border-color 0.3s ease'
                                }}>
                                    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span style={{ background: '#a855f7', color: '#ffffff', fontSize: '0.62rem', fontWeight: 800, padding: '3px 8px', borderRadius: '10px', textTransform: 'uppercase' }}>Essential</span>
                                            <ClipboardCheck size={20} style={{ color: '#a855f7' }} />
                                        </div>
                                        <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#ffffff', marginTop: '4px' }}>Registration & Patta Transfer</h3>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', lineHeight: '1.6' }}>
                                            End-to-end assistance for Sub-Registrar office registrations, sale deed drafting, and seamless name transfer for Patta, Chitta, and property tax records.
                                        </p>
                                    </div>
                                </div>

                                {/* Service 3: Legal Consultation */}
                                <div className="ad-card" style={{
                                    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.8) 0%, rgba(139, 92, 246, 0.8) 100%)',
                                    border: '1px solid rgba(255,255,255,0.1)',
                                    borderRadius: 'var(--radius-md)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    minHeight: '260px',
                                    color: '#ffffff',
                                    boxShadow: '0 4px 15px rgba(99, 102, 241, 0.2)'
                                }}>
                                    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '12px', flex: 1 }}>
                                        <div style={{ background: 'rgba(255,255,255,0.15)', width: '38px', height: '38px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                            <User size={20} />
                                        </div>
                                        <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Expert Legal Consultation</h3>
                                        <p style={{ fontSize: '0.85rem', color: 'rgba(255,255,255,0.85)', lineHeight: '1.6' }}>
                                            Get direct consultations with top-tier real estate advocates. We provide actionable legal opinions for property inheritance, partitions, and dispute resolutions.
                                        </p>
                                    </div>
                                    <button 
                                        onClick={() => window.location.href = "mailto:support@propertydocsdevelopers.in"}
                                        style={{ width: '100%', padding: '14px', background: 'rgba(255,255,255,0.15)', color: '#ffffff', border: 'none', borderTop: '1px solid rgba(255,255,255,0.2)', fontWeight: 700, cursor: 'pointer', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                                    >
                                        Book a Consultation <ArrowRight size={14} />
                                    </button>
                                </div>
                            </div>
                        </div>

                        {/* Why Choose Property Docs */}
                        <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', padding: '40px', marginTop: '20px' }}>
                            <div style={{ textAlign: 'center', marginBottom: '32px', maxWidth: '600px', margin: '0 auto 32px auto' }}>
                                <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>Why Choose Property Docs?</h2>
                                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '8px', lineHeight: '1.5' }}>We are a team of seasoned legal experts, real estate analysts, and compliance officers dedicated to making property transactions secure and transparent.</p>
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '24px' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', textAlign: 'center' }}>
                                    <div style={{ background: 'var(--primary-glow)', padding: '16px', borderRadius: '50%', color: 'var(--primary)' }}><ShieldCheck size={28} /></div>
                                    <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Rigorous Due Diligence</h4>
                                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>We leave no stone unturned. Our experts trace parent documents back 30+ years to rule out any potential litigation risks.</p>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', textAlign: 'center' }}>
                                    <div style={{ background: 'var(--primary-glow)', padding: '16px', borderRadius: '50%', color: 'var(--primary)' }}><Users size={28} /></div>
                                    <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Trusted by Thousands</h4>
                                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Over 2,500 satisfied clients have secured their real estate investments with our comprehensive legal verification.</p>
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center', textAlign: 'center' }}>
                                    <div style={{ background: 'var(--primary-glow)', padding: '16px', borderRadius: '50%', color: 'var(--primary)' }}><FileText size={28} /></div>
                                    <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>End-to-End Registration</h4>
                                    <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>From drafting sale deeds to registering at the sub-registrar office, we handle the entire process on your behalf.</p>
                                </div>
                            </div>
                        </div>

                        {/* FAQ Section */}
                        <div style={{ marginTop: '20px' }}>
                            <div style={{ textAlign: 'center', marginBottom: '32px' }}>
                                <h2 style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>Frequently Asked Questions</h2>
                                <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', marginTop: '8px' }}>Got questions? We have answers.</p>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '800px', margin: '0 auto' }}>
                                {[
                                    { q: "What is an Encumbrance Certificate (EC)?", a: "An EC is a legal document that confirms a property is free from legal or financial liabilities, such as unpaid loans or mortgages. It is crucial for verifying clear title ownership." },
                                    { q: "How long does a title verification take?", a: "Typically, a thorough 30-year parent document tracing and title verification takes about 3 to 5 business days, depending on the availability of historical records." },
                                    { q: "Do you assist with Patta transfer?", a: "Yes, we handle end-to-end Patta and Chitta name transfers after the sale deed registration is completed, ensuring your revenue records are fully updated." },
                                    { q: "Can I get a legal opinion remotely?", a: "Absolutely. You can upload copies of your property documents securely through our portal, and our legal experts will provide a detailed legal opinion report via email." }
                                ].map((faq, i) => (
                                    <div key={i} style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '20px' }}>
                                        <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <HelpCircle size={16} style={{ color: 'var(--primary)' }} /> {faq.q}
                                        </h4>
                                        <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', lineHeight: '1.5', paddingLeft: '24px' }}>{faq.a}</p>
                                    </div>
                                ))}
                            </div>
                        </div>

                        {/* Contact & Footer Section */}
                        <div style={{ marginTop: '40px', marginBottom: '20px' }}>
                            <div style={{ background: 'linear-gradient(135deg, rgba(15,18,25,1) 0%, rgba(30,41,59,1) 100%)', borderRadius: 'var(--radius-lg)', padding: '48px', color: '#fff', border: '1px solid rgba(255,255,255,0.1)' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '40px', marginBottom: '40px' }}>
                                    
                                    {/* Company Info */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        <h3 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--primary)' }}>Property Docs</h3>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', lineHeight: '1.6' }}>
                                            Your trusted partner for all real estate legal verifications and document processing across South India.
                                        </p>
                                        <div style={{ display: 'flex', gap: '12px', marginTop: '8px' }}>
                                            <a href="#" style={{ color: '#9ca3af', textDecoration: 'none', fontSize: '0.85rem' }}>LinkedIn</a>
                                            <a href="#" style={{ color: '#9ca3af', textDecoration: 'none', fontSize: '0.85rem' }}>YouTube</a>
                                        </div>
                                    </div>

                                    {/* Quick Links */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Quick Links</h4>
                                        <a href="#" onClick={(e) => { e.preventDefault(); setActiveTab('locations'); }} style={{ color: '#9ca3af', fontSize: '0.85rem', textDecoration: 'none' }}>Browse Locations</a>
                                        <a href="#" style={{ color: '#9ca3af', fontSize: '0.85rem', textDecoration: 'none' }}>Legal Services</a>
                                        <a href="#" style={{ color: '#9ca3af', fontSize: '0.85rem', textDecoration: 'none' }}>Privacy Policy</a>
                                        <a href="#" style={{ color: '#9ca3af', fontSize: '0.85rem', textDecoration: 'none' }}>Terms of Service</a>
                                    </div>

                                    {/* Contact Us */}
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                        <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Contact Us</h4>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <MapPin size={14} /> 123 Legal Avenue, Chennai, TN
                                        </p>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <Phone size={14} /> +91 98765 43210
                                        </p>
                                        <p style={{ fontSize: '0.85rem', color: '#9ca3af', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <Mail size={14} /> support@propertydocsdevelopers.in
                                        </p>
                                    </div>

                                </div>

                                <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: '24px', textAlign: 'center', color: '#6b7280', fontSize: '0.8rem' }}>
                                    &copy; {new Date().getFullYear()} Property Docs. All rights reserved. Designed for secure real estate transactions.
                                </div>
                            </div>
                        </div>

                    </div>
                )}

                {/* 2. LAYOUTS TAB */}
                {activeTab === 'layouts' && (
                    <div className="layouts-tab-wrapper" style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                        
                        {!isExploring ? (
                            /* Selection landing page */
                            <div className="portal-landing-container" style={{ 
                                flex: 1, 
                                display: 'flex', 
                                flexDirection: 'column', 
                                alignItems: 'center', 
                                justifyContent: 'center',
                                padding: '40px 20px',
                                background: 'var(--bg-main)',
                                backgroundImage: 'radial-gradient(var(--grid-minor) 1.5px, transparent 0)',
                                backgroundSize: '24px 24px',
                                overflowY: 'auto'
                            }}>
                                <div className="portal-card" style={{
                                    width: '100%',
                                    maxWidth: '600px',
                                    background: 'var(--bg-panel)',
                                    border: '1px solid var(--border-color)',
                                    borderRadius: 'var(--radius-lg)',
                                    padding: '32px',
                                    boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
                                    backdropFilter: 'blur(16px)',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '24px'
                                }}>
                                    <div style={{ textAlign: 'center' }}>
                                        <div style={{ display: 'inline-flex', padding: '12px', background: 'var(--primary-glow)', color: 'var(--primary)', borderRadius: '50%', marginBottom: '16px' }}>
                                            <MapPin size={32} />
                                        </div>
                                        <h2 style={{ fontSize: '1.6rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>Interactive Booking System</h2>
                                        <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>Select your state and district to view matching housing layout sheets.</p>
                                    </div>

                                    <div className="location-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
                                        <div className="form-group">
                                            <label>Select State</label>
                                            <select 
                                                value={selectedLocation.state} 
                                                onChange={e => handleStateChange(e.target.value)}
                                                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', width: '100%' }}
                                            >
                                                {uniqueStates.map(s => (
                                                    <option key={s} value={s}>{s}</option>
                                                ))}
                                            </select>
                                        </div>

                                        <div className="form-group">
                                            <label>Select District</label>
                                            <select 
                                                value={selectedLocation.district} 
                                                onChange={e => setSelectedLocation({...selectedLocation, district: e.target.value, layoutId: ''})}
                                                style={{ background: 'var(--bg-input)', border: '1px solid var(--border-color)', color: 'var(--text-primary)', width: '100%' }}
                                            >
                                                {uniqueDistricts.length === 0 ? (
                                                    <option value="">No Districts Available</option>
                                                ) : uniqueDistricts.map(d => (
                                                    <option key={d} value={d}>{d}</option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>

                                    {matchingLayouts.length === 0 ? (
                                        <div style={{ padding: '20px', background: 'rgba(239, 68, 68, 0.05)', border: '1px solid rgba(239, 68, 68, 0.15)', borderRadius: 'var(--radius-sm)', color: '#ef4444', textAlign: 'center', fontSize: '0.85rem' }}>
                                            No layouts registered in {selectedLocation.district}, {selectedLocation.state}. Please check another location.
                                        </div>
                                    ) : (
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Available Layout Projects</label>
                                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                                {matchingLayouts.map(l => {
                                                    const total = l.plots.filter(p => !p.classification || p.classification === 'plot').length;
                                                    const avail = l.plots.filter(p => p.status === 'available' || p.status === 'premium').length;
                                                    const isSelected = selectedLocation.layoutId === l.id;
                                                    
                                                    return (
                                                        <div 
                                                            key={l.id}
                                                            onClick={() => setSelectedLocation(prev => ({ ...prev, layoutId: l.id }))}
                                                            style={{
                                                                padding: '16px',
                                                                background: isSelected ? 'var(--primary-glow)' : 'rgba(255,255,255,0.01)',
                                                                border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                                                                borderRadius: 'var(--radius-sm)',
                                                                cursor: 'pointer',
                                                                display: 'flex',
                                                                justifyContent: 'space-between',
                                                                alignItems: 'center',
                                                                transition: 'all 0.2s ease'
                                                            }}
                                                        >
                                                            <div>
                                                                <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem', display: 'block' }}>{l.name}</strong>
                                                                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Location: {l.area || 'Vijayamangalam'}</span>
                                                            </div>
                                                            <div style={{ textAlign: 'right', fontSize: '0.78rem' }}>
                                                                <strong style={{ color: 'var(--color-available)' }}>{avail} / {total} Plots</strong>
                                                                <span style={{ display: 'block', fontSize: '0.65rem', color: 'var(--text-muted)' }}>Available</span>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>
                                    )}

                                    <button 
                                        className="btn-primary" 
                                        onClick={() => {
                                            if (selectedLocation.layoutId) {
                                                setIsExploring(true);
                                            } else {
                                                showToast("Please select a layout project first.", "warning");
                                            }
                                        }}
                                        disabled={matchingLayouts.length === 0}
                                        style={{ width: '100%', padding: '14px', borderRadius: 'var(--radius-md)', fontSize: '0.95rem', gap: '10px' }}
                                    >
                                        Explore Map & Book Plots <ChevronRight size={18} />
                                    </button>
                                </div>
                            </div>
                        ) : (
                            /* Map Explorer page */
                            <div className="map-explorer-container" style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                                <div className="map-explorer-header" style={{ 
                                    background: 'var(--bg-panel)', 
                                    borderBottom: '1px solid var(--border-color)', 
                                    display: 'flex', 
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    padding: '8px 16px',
                                    zIndex: 50,
                                    flexShrink: 0,
                                    gap: '16px',
                                    flexWrap: 'wrap'
                                }}>
                                    {/* Left: Navigation and Location info */}
                                    <div className="header-left" style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <button 
                                            className="btn-secondary" 
                                            onClick={() => {
                                                setIsExploring(false);
                                                setUserSelectedPlotId(null);
                                                setBookingSuccess(null);
                                            }}
                                            style={{ padding: '6px 12px', fontSize: '0.75rem', gap: '6px' }}
                                        >
                                            <ArrowLeft size={14} /> Back to Locations
                                        </button>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.82rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                                            <MapPin size={13} style={{ color: 'var(--primary)' }} />
                                            <span>{selectedLocation.state} / {selectedLocation.district} / {activeLayout.name}</span>
                                        </div>
                                    </div>

                                    {/* Center: Booking Occupancy Progress Bar */}
                                    <div className="header-center" style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                                        <Building2 size={12} style={{ color: 'var(--primary)' }} />
                                        <span>Occupancy:</span>
                                        <strong style={{ color: 'var(--text-primary)' }}>
                                            {plotsCount.total > 0 ? Math.round(((plotsCount.sold + plotsCount.reserved) / plotsCount.total) * 100) : 0}%
                                        </strong>
                                        <div style={{ width: '80px', height: '6px', background: 'rgba(255,255,255,0.08)', borderRadius: '3px', overflow: 'hidden' }}>
                                            <div style={{ 
                                                width: `${plotsCount.total > 0 ? ((plotsCount.sold + plotsCount.reserved) / plotsCount.total) * 100 : 0}%`, 
                                                height: '100%', 
                                                background: 'linear-gradient(to right, var(--color-reserved), var(--color-sold))', 
                                                borderRadius: '3px' 
                                            }} />
                                        </div>
                                    </div>

                                    {/* Right: Status Legend Indicators & Filter Selector */}
                                    <div className="header-right" style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                                        {/* Status legends */}
                                        <div className="status-legends" style={{ display: 'flex', gap: '10px', fontSize: '0.68rem', fontWeight: 600 }}>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-available)' }}>
                                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-available)' }} /> Avail ({plotsCount.available})
                                            </span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-premium)' }}>
                                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-premium)' }} /> Prem ({plotsCount.premium})
                                            </span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-reserved)' }}>
                                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-reserved)' }} /> Res ({plotsCount.reserved})
                                            </span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--color-sold)' }}>
                                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: 'var(--color-sold)' }} /> Sold ({plotsCount.sold})
                                            </span>
                                            <span style={{ display: 'flex', alignItems: 'center', gap: '4px', color: '#ec4899' }}>
                                                <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#ec4899' }} /> Rentals ({plotsCount.rentals})
                                            </span>
                                        </div>

                                        {/* Filters */}
                                        <div style={{ display: 'flex', gap: '4px', background: 'rgba(255,255,255,0.03)', padding: '2px', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                                            <button 
                                                onClick={() => setFilterCategory('all')} 
                                                className={`btn-filter ${filterCategory === 'all' ? 'active' : ''}`}
                                                style={{ padding: '3px 6px', fontSize: '0.68rem', border: 'none', borderRadius: '2px', cursor: 'pointer' }}
                                            >
                                                All
                                            </button>
                                            <button 
                                                onClick={() => setFilterCategory('available')} 
                                                className={`btn-filter ${filterCategory === 'available' ? 'active' : ''}`}
                                                style={{ padding: '3px 6px', fontSize: '0.68rem', border: 'none', borderRadius: '2px', cursor: 'pointer' }}
                                            >
                                                Available
                                            </button>
                                            <button 
                                                onClick={() => setFilterCategory('premium')} 
                                                className={`btn-filter ${filterCategory === 'premium' ? 'active' : ''}`}
                                                style={{ padding: '3px 6px', fontSize: '0.68rem', border: 'none', borderRadius: '2px', cursor: 'pointer' }}
                                            >
                                                Premium
                                            </button>
                                            <button 
                                                onClick={() => setFilterCategory('rentals')} 
                                                className={`btn-filter ${filterCategory === 'rentals' ? 'active' : ''}`}
                                                style={{ padding: '3px 6px', fontSize: '0.68rem', border: 'none', borderRadius: '2px', cursor: 'pointer' }}
                                            >
                                                Rentals
                                            </button>
                                        </div>
                                    </div>
                                </div>

                                {/* Main Map and Checkout workspace split */}
                                <div className="map-explorer-workspace" style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
                                    {/* Left Sidebar: Plots Directory */}
                                    <aside className="plots-sidebar" style={{
                                        width: sidebarCollapsed ? '70px' : '280px',
                                        flexShrink: 0,
                                        borderRight: '1px solid var(--border-color)',
                                        background: 'var(--bg-panel)',
                                        display: 'flex',
                                        flexDirection: 'column',
                                        height: '100%',
                                        zIndex: 40,
                                        overflow: 'hidden',
                                        transition: 'width 0.3s cubic-bezier(0.4, 0, 0.2, 1)'
                                    }}>
                                        {sidebarCollapsed ? (
                                            /* Collapsed Narrow View */
                                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%', padding: '16px 6px', overflowY: 'auto' }} className="custom-scrollbar">
                                                <div style={{ fontSize: '0.62rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', textAlign: 'center', marginBottom: '8px', borderBottom: '1px solid var(--border-color)', width: '100%', paddingBottom: '6px' }}>
                                                    PLOTS
                                                </div>
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' }}>
                                                    {filteredPlots.map(p => {
                                                        const isSelected = userSelectedPlotId === p.id;
                                                        return (
                                                            <button
                                                                key={p.id}
                                                                onClick={() => handleSelectPlot(p.id)}
                                                                title={p.id}
                                                                style={{
                                                                    width: '100%',
                                                                    padding: '8px 2px',
                                                                    fontSize: '0.8rem',
                                                                    fontWeight: 800,
                                                                    borderRadius: '4px',
                                                                    background: isSelected ? 'var(--primary)' : 'var(--bg-surface)',
                                                                    color: isSelected ? '#ffffff' : 'var(--text-primary)',
                                                                    border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                                                                    cursor: 'pointer',
                                                                    textAlign: 'center',
                                                                    textOverflow: 'ellipsis',
                                                                    whiteSpace: 'nowrap',
                                                                    overflow: 'hidden',
                                                                    transition: 'all 0.2s'
                                                                }}
                                                            >
                                                                {p.id.replace(/^(?:plot|lot|p|l)?\s*[-._\s]\s*/i, '').trim()}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ) : (
                                            /* Full Sidebar Content */
                                            <>
                                                {/* Sidebar Header with Title & Count */}
                                                <div style={{
                                                    padding: '16px 20px',
                                                    borderBottom: '1px solid var(--border-color)',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '8px'
                                                }}>
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                        <h3 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.5px', margin: 0 }}>
                                                            PLOTS DIRECTORY
                                                        </h3>
                                                        <span style={{ 
                                                            fontSize: '0.7rem', 
                                                            color: 'var(--primary)', 
                                                            background: 'var(--primary-glow)', 
                                                            padding: '2px 8px', 
                                                            borderRadius: '10px',
                                                            fontWeight: 700
                                                        }}>
                                                            {filteredPlots.length} Plots
                                                        </span>
                                                    </div>
                                                    
                                                    {/* Search box input */}
                                                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                                        <Search size={14} style={{ position: 'absolute', left: '12px', color: 'var(--text-muted)' }} />
                                                        <input 
                                                            type="text" 
                                                            placeholder="Search plot number..." 
                                                            value={searchQuery}
                                                            onChange={e => setSearchQuery(e.target.value)}
                                                            style={{
                                                                width: '100%',
                                                                padding: '8px 12px 8px 34px',
                                                                fontSize: '0.8rem',
                                                                borderRadius: 'var(--radius-sm)',
                                                                background: 'var(--bg-input)',
                                                                border: '1px solid var(--border-color)',
                                                                color: 'var(--text-primary)',
                                                                outline: 'none',
                                                                transition: 'border-color 0.2s ease'
                                                            }}
                                                            className="sidebar-search-input"
                                                        />
                                                    </div>
                                                </div>

                                                {/* Scrollable Plots List */}
                                                <div style={{
                                                    flex: 1,
                                                    overflowY: 'auto',
                                                    padding: '12px 16px',
                                                    display: 'flex',
                                                    flexDirection: 'column',
                                                    gap: '8px'
                                                }} className="custom-scrollbar">
                                                    {filteredPlots.length === 0 ? (
                                                        <div style={{ 
                                                            textAlign: 'center', 
                                                            padding: '40px 10px', 
                                                            color: 'var(--text-muted)', 
                                                            fontSize: '0.78rem' 
                                                        }}>
                                                            No matching plots found
                                                        </div>
                                                    ) : (
                                                        filteredPlots.map(p => {
                                                            const isSelected = userSelectedPlotId === p.id;
                                                            return (
                                                                <div
                                                                    key={p.id}
                                                                    onClick={() => handleSelectPlot(p.id)}
                                                                    className={`plot-list-item ${isSelected ? 'selected' : ''}`}
                                                                    style={{
                                                                        padding: '12px 14px',
                                                                        background: isSelected ? 'var(--primary-glow)' : 'rgba(255,255,255,0.01)',
                                                                        border: isSelected ? '1px solid var(--primary)' : '1px solid var(--border-color)',
                                                                        borderRadius: 'var(--radius-sm)',
                                                                        cursor: 'pointer',
                                                                        display: 'flex',
                                                                        justifyContent: 'space-between',
                                                                        alignItems: 'center',
                                                                        transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)'
                                                                    }}
                                                                >
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                                        <span style={{ 
                                                                            fontSize: '0.85rem', 
                                                                            fontWeight: 700, 
                                                                            color: isSelected ? 'var(--primary)' : 'var(--text-primary)' 
                                                                        }}>
                                                                            {p.id}
                                                                        </span>
                                                                        <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                                                            {p.area ? `${p.area.toFixed(1)} m²` : 'N/A'}
                                                                        </span>
                                                                    </div>
                                                                    
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                                        <span className={`status-badge-pill badge-${p.status}`} style={{
                                                                            fontSize: '0.62rem',
                                                                            fontWeight: 700,
                                                                            padding: '2px 8px',
                                                                            borderRadius: '20px',
                                                                            textTransform: 'uppercase',
                                                                            letterSpacing: '0.2px'
                                                                        }}>
                                                                            {p.status}
                                                                        </span>
                                                                    </div>
                                                                </div>
                                                            );
                                                        })
                                                    )}
                                                </div>
                                            </>
                                        )}
                                    </aside>

                                    {/* Sidebar Collapse handle button */}
                                    <button 
                                        className="sidebar-collapse-btn" 
                                        style={{ 
                                            left: sidebarCollapsed ? '69px' : '279px',
                                            zIndex: 45
                                        }}
                                        onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
                                        title={sidebarCollapsed ? "Expand Plots Sidebar" : "Collapse Plots Sidebar"}
                                    >
                                        {sidebarCollapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
                                    </button>

                                    <MapWorkspace 
                                        mapData={activeLayout}
                                        setMapData={setMapData}
                                        selectedPlotId={userSelectedPlotId}
                                        setSelectedPlotId={handleSelectPlot}
                                        currentTool={currentTool}
                                        setCurrentTool={setCurrentTool}
                                        layers={layers}
                                        setLayers={setLayers}
                                        theme={theme}
                                        editMode={false}
                                        setEditMode={() => {}}
                                        showToast={showToast}
                                        isLocked={isLocked}
                                        setIsLocked={setIsLocked}
                                        isAdmin={false}
                                    />

                                    {/* Sidebar booking details drawer */}
                                    <aside className={`editor-panel ${userSelectedPlotId ? '' : 'collapsed'}`} style={{ width: '360px', flexShrink: 0, top: 0, height: '100%' }}>
                                        {selectedPlot && (
                                            <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                                <div className="panel-header" style={{ padding: '16px 20px' }}>
                                                    <h2 style={{ fontSize: '1.05rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                        <ClipboardCheck size={18} style={{ color: 'var(--primary)' }} /> Booking Details
                                                    </h2>
                                                    <button className="btn-icon" onClick={() => { setUserSelectedPlotId(null); setBookingSuccess(null); }}>✕</button>
                                                </div>

                                                <div className="panel-content" style={{ overflowY: 'auto', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', flex: 1 }}>
                                                    
                                                    {bookingSuccess ? (
                                                        /* 3. BOOKING TICKET RECEIPT DESIGN - Perforated movie ticket style */
                                                        <div className="perforated-ticket" style={{
                                                            background: 'linear-gradient(135deg, #1f2330 0%, #151821 100%)',
                                                            border: '1px solid rgba(255,255,255,0.06)',
                                                            borderRadius: '12px',
                                                            overflow: 'hidden',
                                                            boxShadow: '0 8px 25px rgba(0,0,0,0.3)',
                                                            display: 'flex',
                                                            flexDirection: 'column',
                                                            position: 'relative'
                                                        }}>
                                                            {/* Half-circles on left & right for ticket notch */}
                                                            <div style={{ position: 'absolute', left: '-8px', top: '56%', width: '16px', height: '16px', borderRadius: '50%', background: 'var(--bg-panel)', zIndex: 5, borderRight: '1px solid rgba(255,255,255,0.06)' }} />
                                                            <div style={{ position: 'absolute', right: '-8px', top: '56%', width: '16px', height: '16px', borderRadius: '50%', background: 'var(--bg-panel)', zIndex: 5, borderLeft: '1px solid rgba(255,255,255,0.06)' }} />

                                                            {/* Ticket Header */}
                                                            <div style={{ padding: '20px', borderBottom: '1px dashed rgba(255,255,255,0.1)', textAlign: 'center' }}>
                                                                <div style={{ color: 'var(--color-available)', background: 'var(--color-available-glow)', padding: '10px', borderRadius: '50%', display: 'inline-flex', marginBottom: '10px' }}>
                                                                    <CheckCircle size={28} />
                                                                </div>
                                                                <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>Reservation Logged</h3>
                                                                <span style={{ fontSize: '0.62rem', textTransform: 'uppercase', color: 'var(--primary)', fontWeight: 700, letterSpacing: '1px' }}>Awaiting Admin Verification</span>
                                                            </div>

                                                            {/* Ticket Body */}
                                                            <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.8rem' }}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Ticket ID</span>
                                                                    <strong style={{ fontFamily: 'monospace', color: 'var(--text-primary)' }}>{bookingSuccess.id}</strong>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Layout Plan</span>
                                                                    <strong style={{ color: 'var(--text-primary)' }}>{bookingSuccess.layoutName}</strong>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Plot Reserved</span>
                                                                    <strong style={{ color: 'var(--primary)' }}>{bookingSuccess.plotId}</strong>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Client Name</span>
                                                                    <strong style={{ color: 'var(--text-primary)' }}>{bookingSuccess.customerName}</strong>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Phone Number</span>
                                                                    <strong style={{ color: 'var(--text-primary)' }}>{bookingSuccess.customerPhone}</strong>
                                                                </div>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                                                                    <span style={{ color: 'var(--text-muted)' }}>Advance paid</span>
                                                                    <strong style={{ color: 'var(--color-available)' }}>{currencyFormatter.format(bookingSuccess.amountPaid)}</strong>
                                                                </div>
                                                            </div>

                                                            {/* Ticket Stub (perforated section) */}
                                                            <div style={{ padding: '20px', background: 'rgba(0,0,0,0.2)', borderTop: '1px dashed rgba(255,255,255,0.08)', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '12px', alignItems: 'center' }}>
                                                                
                                                                {/* Simulated Barcode */}
                                                                <div className="barcode" style={{ display: 'flex', height: '32px', background: 'transparent', gap: '2px', opacity: 0.6, width: '100%', justifyContent: 'center' }}>
                                                                    {[1,3,1,4,2,1,3,2,1,4,2,3,1,2,1,4,1,2,3,1,2,4,1,3,1,2].map((w, i) => (
                                                                        <span key={i} style={{ width: `${w}px`, height: '100%', background: 'var(--text-primary)' }} />
                                                                    ))}
                                                                </div>

                                                                <button 
                                                                    className="btn-primary" 
                                                                    onClick={() => { setUserSelectedPlotId(null); setBookingSuccess(null); }}
                                                                    style={{ width: '100%', padding: '8px' }}
                                                                >
                                                                    Close Ticket
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        /* Active booking layout selector details */
                                                        <>
                                                            <div style={{ background: 'rgba(0,0,0,0.2)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', padding: '14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Plot Name</span>
                                                                    <span className={`property-badge badge-${selectedPlot.status}`}>{selectedPlot.status}</span>
                                                                </div>
                                                                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>{selectedPlot.id}</div>
                                                                
                                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', borderTop: '1px solid var(--border-color)', paddingTop: '10px', marginTop: '4px', fontSize: '0.78rem' }}>
                                                                    <div>
                                                                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.68rem' }}>Area (m²)</span>
                                                                        <strong style={{ color: 'var(--text-primary)' }}>{selectedPlot.area?.toFixed(1) || 'N/A'} m²</strong>
                                                                    </div>
                                                                    <div>
                                                                        <span style={{ color: 'var(--text-muted)', display: 'block', fontSize: '0.68rem' }}>Price per m²</span>
                                                                        <strong style={{ color: 'var(--text-primary)' }}>{currencyFormatter.format(selectedPlot.price || 0)}</strong>
                                                                    </div>
                                                                </div>
                                                                <div style={{ borderTop: '1px dashed var(--border-color)', paddingTop: '10px', marginTop: '4px', fontSize: '0.85rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                    <span style={{ color: 'var(--text-secondary)' }}>Total Land Value</span>
                                                                    <strong style={{ color: 'var(--primary)', fontSize: '1rem' }}>{currencyFormatter.format((selectedPlot.area || 0) * (selectedPlot.price || 0))}</strong>
                                                                </div>
                                                            </div>

                                                            {/* Check if plot is available or blocked */}
                                                            {selectedPlot.status !== 'available' && selectedPlot.status !== 'premium' ? (
                                                                <div style={{ 
                                                                    background: 'rgba(239, 68, 68, 0.08)', 
                                                                    border: '1px solid rgba(239, 68, 68, 0.2)', 
                                                                    borderRadius: 'var(--radius-sm)', 
                                                                    padding: '16px', 
                                                                    textAlign: 'center', 
                                                                    color: 'var(--color-sold)',
                                                                    fontSize: '0.82rem',
                                                                    display: 'flex',
                                                                    flexDirection: 'column',
                                                                    gap: '6px'
                                                                }}>
                                                                    <strong>Plot Unavailable</strong>
                                                                    <span>This plot has already been reserved or sold. Please select another plot on the map canvas.</span>
                                                                </div>
                                                            ) : (
                                                                <form onSubmit={handleBookPlot} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                                                    <h3 style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '6px', marginBottom: '4px' }}>
                                                                        Reserve Land Plot
                                                                    </h3>

                                                                    <div className="form-group">
                                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><User size={12}/> Full Name</label>
                                                                        <input 
                                                                            type="text" 
                                                                            required 
                                                                            placeholder="Enter your name" 
                                                                            value={bookingForm.name} 
                                                                            onChange={e => setBookingForm({...bookingForm, name: e.target.value})} 
                                                                        />
                                                                    </div>

                                                                    <div className="form-group">
                                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Phone size={12}/> Phone Number</label>
                                                                        <input 
                                                                            type="tel" 
                                                                            required 
                                                                            pattern="[0-9]{10}"
                                                                            placeholder="10-digit mobile number" 
                                                                            value={bookingForm.phone} 
                                                                            onChange={e => setBookingForm({...bookingForm, phone: e.target.value})} 
                                                                        />
                                                                    </div>

                                                                    <div className="form-group">
                                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><Mail size={12}/> Email Address</label>
                                                                        <input 
                                                                            type="email" 
                                                                            required 
                                                                            placeholder="Enter your email" 
                                                                            value={bookingForm.email} 
                                                                            onChange={e => setBookingForm({...bookingForm, email: e.target.value})} 
                                                                        />
                                                                    </div>

                                                                    <div className="form-group">
                                                                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}><CreditCard size={12}/> Advance booking amount (₹)</label>
                                                                        <input 
                                                                            type="number" 
                                                                            required 
                                                                            min="10000"
                                                                            max={(selectedPlot.area || 0) * (selectedPlot.price || 0)}
                                                                            placeholder="Min ₹10,000" 
                                                                            value={bookingForm.advanceAmount} 
                                                                            onChange={e => setBookingForm({...bookingForm, advanceAmount: parseInt(e.target.value) || 0})} 
                                                                        />
                                                                        <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>Min ₹10,000 reservation advance required.</span>
                                                                    </div>

                                                                    <div className="form-group">
                                                                        <label>Preferred Payment Mode</label>
                                                                        <select 
                                                                            value={bookingForm.paymentMethod} 
                                                                            onChange={e => setBookingForm({...bookingForm, paymentMethod: e.target.value})}
                                                                        >
                                                                            <option value="upi">UPI (GPay / PhonePe / Paytm)</option>
                                                                            <option value="card">Credit / Debit Card</option>
                                                                            <option value="netbanking">Net Banking</option>
                                                                            <option value="cash">Direct Bank Deposit / Cash</option>
                                                                        </select>
                                                                    </div>

                                                                    <button 
                                                                        type="submit" 
                                                                        className="btn-primary" 
                                                                        style={{ width: '100%', padding: '12px', borderRadius: 'var(--radius-sm)', marginTop: '8px', fontSize: '0.9rem' }}
                                                                    >
                                                                        Confirm Plot Reservation
                                                                    </button>
                                                                </form>
                                                            )}
                                                        </>
                                                    )}

                                                </div>
                                            </div>
                                        )}
                                    </aside>
                                </div>
                            </div>
                        )}

                    </div>
                )}

                {/* 3. LOCATIONS DIRECTORY TAB */}
                {activeTab === 'locations' && (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }} className="animate-fade-in">
                        
                        {/* TOP NAVBAR (Search & Filters) */}
                        <div style={{ 
                            height: '64px', 
                            background: 'var(--bg-panel)', 
                            borderBottom: '1px solid var(--border-color)', 
                            display: 'flex', 
                            alignItems: 'center', 
                            padding: '0 16px',
                            gap: '12px',
                            zIndex: 20
                        }}>
                            {/* Search Box */}
                            <div style={{ flex: 1, maxWidth: '500px', display: 'flex', gap: '8px', alignItems: 'center' }}>
                                {isLoaded ? (
                                    <StandaloneSearchBox
                                        onLoad={onSearchBoxLoad}
                                        onPlacesChanged={onPlacesChanged}
                                    >
                                        <div style={{ position: 'relative', width: '100%' }}>
                                            <Search size={18} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                                            <input
                                                type="text"
                                                placeholder="City, Neighbourhood, Address..."
                                                style={{
                                                    width: '100%',
                                                    padding: '10px 12px 10px 40px',
                                                    borderRadius: 'var(--radius-sm)',
                                                    border: '1px solid var(--border-color)',
                                                    background: 'var(--bg-panel)',
                                                    color: 'var(--text-primary)',
                                                    fontSize: '0.9rem'
                                                }}
                                                value={userSearchText}
                                                onChange={(e) => setUserSearchText(e.target.value)}
                                            />
                                            {userSearchText && (
                                                <X size={16} onClick={clearSearch} style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', cursor: 'pointer' }} />
                                            )}
                                        </div>
                                    </StandaloneSearchBox>
                                ) : null}
                                <button onClick={handleCurrentLocation} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: '6px', whiteSpace: 'nowrap' }} title="Use My Location">
                                    <MapPin size={16} />
                                </button>
                            </div>

                            {/* Filters (Visual Placeholders matching reference) */}
                            <select style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-panel)', color: 'var(--text-primary)' }}>
                                <option>Min Price</option>
                            </select>
                            <select style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-panel)', color: 'var(--text-primary)' }}>
                                <option>Max Price</option>
                            </select>
                            <select style={{ padding: '8px 12px', borderRadius: '4px', border: '1px solid var(--border-color)', background: 'var(--bg-panel)', color: 'var(--text-primary)', display: 'none' /* hidden on small screens */ }} className="hide-mobile">
                                <option>Property Type</option>
                            </select>
                            
                            <button className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 16px', borderRadius: '4px' }}>
                                <Search size={16} /> Search
                            </button>
                        </div>

                        {/* MAIN CONTENT SPLIT */}
                        <div style={{ flex: 1, display: 'flex', overflow: 'hidden', position: 'relative' }}>
                            
                            {/* LEFT SIDEBAR (Results) */}
                            <div style={{ 
                                width: isDirectoryOpen ? '380px' : '0px', 
                                background: 'var(--bg-panel)', 
                                borderRight: isDirectoryOpen ? '1px solid var(--border-color)' : 'none', 
                                overflowY: 'auto',
                                overflowX: 'hidden', 
                                display: 'flex', 
                                flexDirection: 'column',
                                zIndex: 10,
                                flexShrink: 0,
                                transition: 'all 0.3s ease'
                            }}>
                                <div style={{ padding: '16px', borderBottom: '1px solid var(--border-color)', background: 'var(--bg-main)' }}>
                                    <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                                        {userSearchCoords ? `Properties within 10km (${displayLocations.length})` : 'Locations Directory'}
                                    </h3>
                                    {userSearchCoords && displayLocations.length === 0 && (
                                        <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '8px' }}>
                                            Please refine your search criteria. Suggestions:
                                        </p>
                                    )}
                                    {userSearchCoords && displayLocations.length === 0 && (
                                            <ul style={{ paddingLeft: '20px', marginTop: '4px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                                <li>Modify your search criteria</li>
                                                <li>Update your search location</li>
                                                <li>Broaden your map area</li>
                                            </ul>
                                    )}
                                </div>
                                
                                <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                    {userSearchCoords ? (
                                        displayLocations.map(loc => {
                                            const isOwner = loc.isOwnerListing;
                                            const totalPlots = isOwner ? 1 : (loc.plots ? loc.plots.filter(p => !p.classification || p.classification === 'plot').length : 0);
                                            const availPlots = isOwner ? 1 : (loc.plots ? loc.plots.filter(p => p.status === 'available' || p.status === 'premium').length : 0);
                                            
                                            return (
                                                <div 
                                                    key={loc.id}
                                                    onClick={() => {
                                                        if (isOwner) return;
                                                        setSelectedLocation({
                                                            state: loc.state || "Tamil Nadu",
                                                            district: loc.district || "Erode",
                                                            layoutId: loc.id
                                                        });
                                                        setIsExploring(true);
                                                        setActiveTab('layouts');
                                                    }}
                                                    style={{
                                                        background: 'var(--bg-main)',
                                                        border: '1px solid var(--border-color)',
                                                        borderRadius: 'var(--radius-md)',
                                                        padding: '16px',
                                                        cursor: isOwner ? 'default' : 'pointer',
                                                        display: 'flex',
                                                        flexDirection: 'column',
                                                        gap: '8px',
                                                        transition: 'all 0.2s ease',
                                                        boxShadow: '0 2px 5px rgba(0,0,0,0.05)'
                                                    }}
                                                    className="location-directory-card"
                                                >
                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                        <div>
                                                            <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{loc.name}</h4>
                                                            {loc.distance !== undefined && (
                                                                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{loc.distance.toFixed(1)} km away</span>
                                                            )}
                                                        </div>
                                                        {(() => {
                                                            let bgClass = 'var(--primary-glow)';
                                                            let iconColor = 'var(--primary)';
                                                            
                                                            if (isOwner) {
                                                                switch (loc.category) {
                                                                    case 'rental_house': bgClass = 'rgba(147, 51, 234, 0.1)'; iconColor = '#9333ea'; break;
                                                                    case 'pg': bgClass = 'rgba(219, 39, 119, 0.1)'; iconColor = '#db2777'; break;
                                                                    case 'room': bgClass = 'rgba(234, 88, 12, 0.1)'; iconColor = '#ea580c'; break;
                                                                    case 'bogithu': bgClass = 'rgba(2, 132, 199, 0.1)'; iconColor = '#0284c7'; break;
                                                                    default: bgClass = 'rgba(22, 163, 74, 0.1)'; iconColor = '#16a34a'; break;
                                                                }
                                                            }

                                                            return (
                                                                <div style={{ background: bgClass, color: iconColor, padding: '6px', borderRadius: '50%' }}>
                                                                    <MapPin size={16} />
                                                                </div>
                                                            );
                                                        })()}
                                                    </div>

                                                    {isOwner ? (
                                                        <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                                            <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                                                                {loc.category === 'bogithu' ? `₹${Number(loc.bogithuAmount).toLocaleString()} for ${loc.bogithuYears} Yrs` : `₹${Number(loc.rentAmount).toLocaleString()} / month`}
                                                            </div>
                                                            <div>Owner: {loc.contactName}</div>
                                                            <div>Ph: {loc.contactPhone}</div>
                                                            {loc.landmark && <div>Landmark: {loc.landmark}</div>}
                                                            {loc.description && (
                                                                <div style={{ marginTop: '8px', fontStyle: 'italic', color: 'var(--text-muted)' }}>
                                                                    "{loc.description}"
                                                                </div>
                                                            )}
                                                            {loc.media && loc.media.length > 0 && (
                                                                <div style={{ display: 'flex', gap: '8px', overflowX: 'auto', paddingBottom: '4px', marginTop: '12px' }}>
                                                                    {loc.media.map((m, idx) => (
                                                                        <div key={idx} style={{ flexShrink: 0, width: '100px', height: '70px', borderRadius: '4px', overflow: 'hidden', background: '#000', position: 'relative' }}>
                                                                            {m.type === 'video' ? (
                                                                                <>
                                                                                    <video src={m.url} style={{ width: '100%', height: '100%', objectFit: 'cover' }} controls />
                                                                                </>
                                                                            ) : (
                                                                                <img src={m.url} alt="property" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                            <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                                                                <button 
                                                                    className="btn-primary" 
                                                                    style={{ flex: 1, padding: '8px' }} 
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        if (!authUser) {
                                                                            handleGoogleLogin();
                                                                            return;
                                                                        }
                                                                        setSelectedContactListing(loc);
                                                                        setContactModalOpen(true);
                                                                    }}
                                                                >
                                                                    {authUser ? 'Show Contact' : 'Log in to Contact'}
                                                                </button>
                                                                <button
                                                                    className="btn-secondary"
                                                                    style={{ padding: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        if (!authUser) {
                                                                            handleGoogleLogin();
                                                                            return;
                                                                        }
                                                                        toggleFavorite(loc.id);
                                                                    }}
                                                                >
                                                                    <svg width="20" height="20" viewBox="0 0 24 24" fill={isFavorite(loc.id) ? "#ef4444" : "none"} stroke={isFavorite(loc.id) ? "#ef4444" : "currentColor"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                                        <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path>
                                                                    </svg>
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <div style={{ display: 'flex', gap: '16px', borderTop: '1px solid var(--border-color)', paddingTop: '8px', fontSize: '0.8rem' }}>
                                                            <div>
                                                                <span style={{ color: 'var(--text-muted)' }}>Total: </span>
                                                                <strong style={{ color: 'var(--text-primary)' }}>{totalPlots}</strong>
                                                            </div>
                                                            <div>
                                                                <span style={{ color: 'var(--text-muted)' }}>Available: </span>
                                                                <strong style={{ color: 'var(--color-available)' }}>{availPlots}</strong>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })
                                    ) : (
                                        uniqueStates.map(stateName => {
                                            const dists = displayLocations.filter(l => (l.state || "Tamil Nadu") === stateName);
                                            if (dists.length === 0) return null;
                                            
                                            const districts = [...new Set(dists.map(l => l.district || "Erode"))];

                                            return (
                                                <div key={stateName} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                                                    <h4 style={{ fontSize: '0.9rem', color: 'var(--primary)', fontWeight: 700, textTransform: 'uppercase' }}>
                                                        {stateName}
                                                    </h4>
                                                    
                                                    {districts.map(distName => {
                                                        const layoutsInDist = dists.filter(l => (l.district || "Erode") === distName && !l.isOwnerListing);
                                                        const ownersInDist = dists.filter(l => (l.district || "Erode") === distName && l.isOwnerListing);
                                                        const isExpanded = expandedDistricts[distName];
                                                        
                                                        return (
                                                            <div key={distName} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                                                <div 
                                                                    onClick={() => toggleDistrict(distName)}
                                                                    style={{
                                                                        background: 'var(--bg-main)',
                                                                        border: '1px solid var(--border-color)',
                                                                        borderRadius: 'var(--radius-sm)',
                                                                        padding: '12px',
                                                                        cursor: 'pointer',
                                                                        display: 'flex',
                                                                        flexDirection: 'column',
                                                                        gap: '8px'
                                                                    }}
                                                                    className="location-directory-card"
                                                                >
                                                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                        <strong style={{ fontSize: '0.95rem' }}>{distName}</strong>
                                                                        {isExpanded ? <ChevronRight size={14} color="var(--primary)" style={{transform: 'rotate(90deg)', transition: '0.2s'}} /> : <ChevronRight size={14} color="var(--primary)" style={{transition: '0.2s'}} />}
                                                                    </div>
                                                                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                                                        {layoutsInDist.length} Projects, {ownersInDist.length} Rentals
                                                                    </div>
                                                                </div>
                                                                
                                                                {isExpanded && ownersInDist.length > 0 && (
                                                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingLeft: '12px', marginTop: '4px', borderLeft: '2px solid var(--border-color)', marginLeft: '6px' }}>
                                                                        {ownersInDist.map(rental => (
                                                                            <div
                                                                                key={rental.id}
                                                                                onClick={() => {
                                                                                    if (rental.lat && rental.lng) {
                                                                                        setFocusedLocation(rental);
                                                                                    }
                                                                                }}
                                                                                style={{
                                                                                    padding: '8px',
                                                                                    background: 'var(--bg-panel)',
                                                                                    borderRadius: '4px',
                                                                                    cursor: 'pointer',
                                                                                    fontSize: '0.85rem',
                                                                                    border: '1px solid transparent',
                                                                                    transition: 'border 0.2s ease',
                                                                                    display: 'flex',
                                                                                    flexDirection: 'column',
                                                                                    gap: '4px'
                                                                                }}
                                                                                onMouseEnter={e => e.currentTarget.style.border = '1px solid var(--primary)'}
                                                                                onMouseLeave={e => e.currentTarget.style.border = '1px solid transparent'}
                                                                            >
                                                                                <div style={{ fontWeight: 600 }}>{rental.name || 'Property'}</div>
                                                                                <div style={{ color: 'var(--text-secondary)' }}>
                                                                                    {rental.category === 'bogithu' ? `₹${Number(rental.bogithuAmount).toLocaleString()} / ${rental.bogithuYears} Yrs` : `₹${Number(rental.rentAmount).toLocaleString()}/mo`}
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            {/* RIGHT SIDE MAP */}
                            <div style={{ flex: 1, position: 'relative', display: 'flex' }}>
                                <div 
                                    onClick={() => setIsDirectoryOpen(!isDirectoryOpen)}
                                    style={{
                                        position: 'absolute',
                                        left: 0,
                                        top: '16px',
                                        zIndex: 100,
                                        background: 'var(--bg-panel)',
                                        border: '1px solid var(--border-color)',
                                        borderLeft: 'none',
                                        borderRadius: '0 8px 8px 0',
                                        padding: '10px 4px',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        boxShadow: '2px 0 8px rgba(0,0,0,0.1)'
                                    }}
                                    title={isDirectoryOpen ? "Collapse Directory" : "Expand Directory"}
                                >
                                    {isDirectoryOpen ? <ChevronLeft size={18} color="var(--primary)" /> : <ChevronRight size={18} color="var(--primary)" />}
                                </div>
                                <div style={{ flex: 1, position: 'relative' }}>
                                    <GlobalMap 
                                        locations={filteredLocations} 
                                        center={focusedLocation ? { lat: focusedLocation.lat, lng: focusedLocation.lng } : userSearchCoords} 
                                        zoom={focusedLocation || userSearchCoords ? 13 : null} 
                                        focusedLocation={focusedLocation}
                                        onFilteredLocationsChange={setDrawnFilteredLocations}
                                        clearBoundaryTrigger={clearBoundaryTrigger}
                                        authUser={authUser}
                                        onLoginReq={handleGoogleLogin}
                                        isFavorite={isFavorite}
                                        onToggleFavorite={toggleFavorite}
                                        onContactOwner={(loc) => {
                                            setSelectedContactListing(loc);
                                            setContactModalOpen(true);
                                        }}
                                    />
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {/* FAVORITES TAB */}
                {activeTab === 'favorites' && (
                    <div style={{ flex: 1, overflowY: 'auto', padding: '24px', background: 'var(--bg-main)' }} className="animate-fade-in">
                        <h2 style={{ fontSize: '1.5rem', fontWeight: 800, marginBottom: '24px', color: 'var(--text-primary)' }}>My Favorites</h2>
                        {!authUser ? (
                            <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                                <Heart size={48} style={{ color: 'var(--text-muted)', marginBottom: '16px' }} />
                                <h3 style={{ fontSize: '1.2rem', marginBottom: '8px' }}>Log in to view favorites</h3>
                                <p style={{ color: 'var(--text-secondary)', marginBottom: '20px' }}>Sign in to save and view your favorite rental properties.</p>
                                <button className="btn-primary" onClick={handleGoogleLogin} style={{ padding: '10px 24px', fontSize: '1rem' }}>Log in / Sign up</button>
                            </div>
                        ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '20px' }}>
                                {(() => {
                                    const favListings = (database.userFavorites || [])
                                        .filter(f => f.userUid === authUser.uid)
                                        .map(f => {
                                            const listing = (database.ownerListings || []).find(l => l.id === f.listingId);
                                            return listing ? { ...listing, isOwnerListing: true } : null;
                                        })
                                        .filter(l => l !== null);
                                    
                                    if (favListings.length === 0) {
                                        return (
                                            <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '40px', color: 'var(--text-muted)' }}>
                                                <Heart size={48} style={{ opacity: 0.5, marginBottom: '16px' }} />
                                                <p>You haven't saved any favorites yet.</p>
                                            </div>
                                        );
                                    }

                                    return favListings.map(loc => (
                                        <div key={loc.id} style={{
                                            background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: '16px', display: 'flex', flexDirection: 'column', gap: '8px', boxShadow: '0 2px 5px rgba(0,0,0,0.05)'
                                        }}>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                                <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>{loc.title || 'Property'}</h4>
                                                <button onClick={() => toggleFavorite(loc.id)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', padding: '4px' }}>
                                                    <Heart size={20} fill="#ef4444" color="#ef4444" />
                                                </button>
                                            </div>
                                            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                                <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px' }}>
                                                    {loc.category === 'bogithu' ? `₹${Number(loc.bogithuAmount).toLocaleString()} for ${loc.bogithuYears} Yrs` : `₹${Number(loc.rentAmount).toLocaleString()} / month`}
                                                </div>
                                                <div><MapPin size={12} style={{ display: 'inline', marginRight: '4px' }}/>{loc.location}, {loc.pincode}</div>
                                                <div style={{ marginTop: '8px' }}>Ph: {loc.contactPhone}</div>
                                                <a href={`tel:${loc.contactPhone}`} className="btn-primary" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: '12px', padding: '8px' }}>Call Owner</a>
                                            </div>
                                        </div>
                                    ));
                                })()}
                            </div>
                        )}
                    </div>
                )}

                {/* 5. SETTINGS TAB */}
                {activeTab === 'settings' && (
                    <div style={{ flex: 1, overflowY: 'auto', padding: '32px 24px' }} className="animate-fade-in tab-content-scroll">
                        <div style={{ marginBottom: '24px' }}>
                            <h2 style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-primary)' }}>Preferences & Support</h2>
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>Customize the portal theme view and get in touch with our help desk support team.</p>
                        </div>

                        <div className="settings-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '24px' }}>
                            {/* Theme select card */}
                            <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', padding: '24px' }}>
                                <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '16px' }}>Portal Interface Theme</h3>
                                <div className="form-group" style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <label>Active Theme</label>
                                    <select 
                                        className="theme-selector" 
                                        value={theme} 
                                        onChange={(e) => {
                                            // Trigger document root rewrite as well
                                            document.documentElement.setAttribute('data-theme', e.target.value);
                                            localStorage.setItem('property_docs_active_theme', e.target.value);
                                            // Trigger parent reload through local states
                                            window.location.reload();
                                        }}
                                        style={{ width: '100%', background: 'var(--bg-input)' }}
                                    >
                                        <option value="property-docs-light">Light Mode</option>
                                        <option value="property_docs">Dark Mode</option>
                                    </select>
                                </div>
                            </div>

                            {/* Help Desk support card */}
                            <div style={{ background: 'var(--bg-panel)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-lg)', padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
                                <h3 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)' }}>Contact Property Docs Support</h3>
                                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                                    Have any questions about boundaries, payments, or registrations? Get in touch with our office.
                                </p>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Phone size={14} style={{ color: 'var(--primary)' }} />
                                        <span>{systemSettings.supportPhone}</span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <Mail size={14} style={{ color: 'var(--primary)' }} />
                                        <span>{systemSettings.supportEmail}</span>
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                                        <MapPin size={14} style={{ color: 'var(--primary)', flexShrink: 0, marginTop: '2px' }} />
                                        <span>{systemSettings.officeAddress}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            </div>

            {/* Mobile Bottom Navigation Bar */}
            <div className="mobile-bottom-nav">
                {[
                    { id: 'home', label: 'Home', icon: <Home size={20} /> },
                    { id: 'locations', label: 'Locations', icon: <MapPin size={20} /> },
                    { id: 'favorites', label: 'Favorites', icon: <Heart size={20} /> },
                    { id: 'settings', label: 'Settings', icon: <Sliders size={20} /> },
                ].map(t => (
                    <button
                        key={t.id}
                        onClick={() => {
                            setActiveTab(t.id);
                            if (t.id !== 'layouts') {
                                setIsExploring(false);
                            }
                        }}
                        className={activeTab === t.id ? 'active' : ''}
                    >
                        {t.icon}
                        <span>{t.label}</span>
                    </button>
                ))}
            </div>

            {/* Custom styling rules scoped to the portal */}
            <style dangerouslySetInnerHTML={{__html: `
                .user-nav-item {
                    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .user-nav-item:hover {
                    background: rgba(255,255,255,0.03) !important;
                    color: var(--text-primary) !important;
                }
                .user-nav-item.active:hover {
                    background: var(--primary) !important;
                    color: #ffffff !important;
                }
                .ad-card:hover {
                    transform: translateY(-4px);
                    border-color: var(--primary) !important;
                }
                .location-directory-card:hover {
                    transform: translateY(-2px);
                    border-color: var(--primary) !important;
                    box-shadow: 0 6px 18px rgba(0,0,0,0.15) !important;
                }
                .video-playlist-item {
                    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .video-playlist-item:hover {
                    background: rgba(255,255,255,0.03) !important;
                    border-color: var(--primary) !important;
                    transform: translateX(4px);
                }
                .logout-hover-effect {
                    transition: transform 0.2s ease, filter 0.2s ease;
                }
                .logout-hover-effect:hover {
                    transform: scale(1.15);
                    filter: drop-shadow(0 0 4px rgba(239, 68, 68, 0.4));
                }
                .animate-fade-in {
                    animation: fadeIn 0.3s ease-out forwards;
                }
                @keyframes fadeIn {
                    from { opacity: 0; transform: translateY(4px); }
                    to { opacity: 1; transform: translateY(0); }
                }
                .kpi-card {
                    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .kpi-card:hover {
                    transform: translateY(-4px);
                    border-color: var(--primary) !important;
                    box-shadow: 0 10px 25px rgba(0,0,0,0.15) !important;
                    background: rgba(255, 255, 255, 0.02) !important;
                }
                .plot-list-item {
                    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .plot-list-item:hover {
                    transform: translateX(2px);
                    background: rgba(255, 255, 255, 0.03) !important;
                    border-color: var(--primary) !important;
                }
                .plot-list-item.selected {
                    background: var(--primary-glow) !important;
                    border-color: var(--primary) !important;
                    box-shadow: 0 2px 8px rgba(0,0,0,0.1);
                }
                .status-badge-pill {
                    font-size: 0.62rem;
                    font-weight: 700;
                    padding: 2px 8px;
                    border-radius: 20px;
                    text-transform: uppercase;
                }
                .status-badge-pill.badge-available {
                    background: var(--color-available-glow);
                    color: var(--color-available);
                }
                .status-badge-pill.badge-sold {
                    background: var(--color-sold-glow);
                    color: var(--color-sold);
                }
                .status-badge-pill.badge-reserved {
                    background: var(--color-reserved-glow);
                    color: var(--color-reserved);
                }
                .status-badge-pill.badge-premium {
                    background: var(--color-premium-glow);
                    color: var(--color-premium);
                }
                .sidebar-search-input:focus {
                    border-color: var(--primary) !important;
                    box-shadow: 0 0 0 2px var(--primary-glow);
                }
                .custom-scrollbar::-webkit-scrollbar {
                    width: 6px;
                }
                .custom-scrollbar::-webkit-scrollbar-track {
                    background: transparent;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb {
                    background: rgba(255, 255, 255, 0.1);
                    border-radius: 3px;
                }
                .custom-scrollbar::-webkit-scrollbar-thumb:hover {
                    background: rgba(255, 255, 255, 0.2);
                }

                /* ============ MOBILE RESPONSIVE ============ */

                /* --- Bottom navigation bar for mobile --- */
                @media (max-width: 768px) {
                    .user-portal-container {
                        padding-bottom: 60px !important;
                        overflow-y: auto !important;
                        overflow-x: hidden !important;
                    }

                    /* Navbar: shrink height, hide nav tabs and user session pill */
                    .user-navbar {
                        height: 52px !important;
                        padding: 0 12px !important;
                    }
                    .user-navbar .mobile-hide-nav-tabs {
                        display: none !important;
                    }
                    .user-navbar .mobile-hide-session {
                        display: none !important;
                    }

                    /* Bottom tab bar */
                    .mobile-bottom-nav {
                        display: flex !important;
                    }

                    /* Home tab content */
                    .home-tab-content {
                        padding: 20px 12px !important;
                        gap: 24px !important;
                    }

                    /* Hero banner */
                    .hero-banner {
                        padding: 32px 16px !important;
                    }
                    .hero-banner h1 {
                        font-size: 1.4rem !important;
                    }
                    .hero-cta-row {
                        flex-direction: column !important;
                        gap: 8px !important;
                    }
                    .hero-cta-row button {
                        width: 100% !important;
                    }

                    /* KPI cards grid */
                    .kpi-grid-row {
                        grid-template-columns: 1fr !important;
                        gap: 12px !important;
                    }
                    .kpi-card {
                        padding: 16px !important;
                    }

                    /* Video walkthrough section */
                    .video-section-grid {
                        grid-template-columns: 1fr !important;
                        gap: 16px !important;
                    }
                    .video-playlist-column {
                        max-height: 200px !important;
                    }

                    /* Ad cards grid */
                    .ads-grid {
                        grid-template-columns: 1fr !important;
                        gap: 16px !important;
                    }
                    .ad-card {
                        min-height: 220px !important;
                    }

                    /* Layout landing card */
                    .portal-landing-container {
                        padding: 20px 12px !important;
                    }
                    .portal-card {
                        padding: 20px !important;
                    }
                    .portal-card .location-grid {
                        grid-template-columns: 1fr !important;
                    }

                    /* Map Explorer - complete mobile overhaul (movie ticket booking style) */
                    
                    /* The layouts tab wrapper needs scrolling on mobile */
                    .layouts-tab-wrapper {
                        overflow-y: auto !important;
                        overflow-x: hidden !important;
                    }

                    /* The layouts tab outer div needs to allow scrolling */
                    .map-explorer-container {
                        overflow-y: auto !important;
                        overflow-x: hidden !important;
                        height: auto !important;
                        min-height: 100% !important;
                    }

                    .map-explorer-header {
                        flex-direction: column !important;
                        align-items: flex-start !important;
                        gap: 8px !important;
                        padding: 8px 12px !important;
                        flex-shrink: 0 !important;
                    }
                    .map-explorer-header .header-left {
                        flex-wrap: wrap;
                        gap: 6px !important;
                        width: 100%;
                    }
                    .map-explorer-header .header-left .btn-secondary {
                        padding: 5px 10px !important;
                        font-size: 0.7rem !important;
                    }
                    .map-explorer-header .header-left > div {
                        font-size: 0.72rem !important;
                    }
                    .map-explorer-header .header-center {
                        display: none !important;
                    }
                    .map-explorer-header .header-right {
                        width: 100%;
                        overflow-x: auto;
                        -webkit-overflow-scrolling: touch;
                    }
                    .map-explorer-header .header-right .status-legends {
                        display: none !important;
                    }

                    /* Workspace: stack everything vertically, allow natural scroll */
                    .map-explorer-workspace {
                        flex-direction: column !important;
                        height: auto !important;
                        min-height: 0 !important;
                        overflow: visible !important;
                    }

                    /* Hide the plots sidebar completely on mobile - users tap on map directly */
                    .plots-sidebar {
                        display: none !important;
                    }

                    /* Hide sidebar collapse toggle */
                    .sidebar-collapse-btn {
                        display: none !important;
                    }

                    /* Map canvas: give it a proper fixed height so it's visible & touchable */
                    .map-workspace {
                        height: 55vh !important;
                        min-height: 280px !important;
                        max-height: 55vh !important;
                        flex: none !important;
                        width: 100% !important;
                    }

                    /* Booking editor panel: flows INLINE below the map (NOT fixed overlay) */
                    .editor-panel {
                        position: relative !important;
                        width: 100% !important;
                        max-height: none !important;
                        height: auto !important;
                        border-radius: 0 !important;
                        border-left: none !important;
                        border-top: 1px solid var(--border-color) !important;
                        z-index: 1 !important;
                        box-shadow: none !important;
                        top: auto !important;
                        bottom: auto !important;
                        left: auto !important;
                        right: auto !important;
                        flex-shrink: 0 !important;
                        transform: none !important;
                        opacity: 1 !important;
                        overflow: visible !important;
                    }
                    .editor-panel.collapsed {
                        display: none !important;
                        transform: none !important;
                    }
                    .editor-panel .panel-content {
                        overflow: visible !important;
                        max-height: none !important;
                        padding-bottom: 80px !important;
                    }

                    /* Locations directory */
                    .locations-grid {
                        grid-template-columns: 1fr !important;
                        gap: 12px !important;
                    }

                    /* Bookings section */
                    .bookings-profile-header {
                        flex-direction: column !important;
                        gap: 12px !important;
                        text-align: center !important;
                    }
                    .bookings-profile-header .profile-actions {
                        width: 100%;
                        justify-content: center;
                    }
                    .bookings-tickets-grid {
                        grid-template-columns: 1fr !important;
                        gap: 16px !important;
                    }

                    /* Settings grid */
                    .settings-grid {
                        grid-template-columns: 1fr !important;
                        gap: 16px !important;
                    }

                    /* General tab content */
                    .tab-content-scroll {
                        padding: 20px 12px !important;
                    }
                }

                /* Tablet breakpoint */
                @media (min-width: 769px) and (max-width: 1024px) {
                    .user-navbar .user-nav-item span {
                        display: none;
                    }
                    .video-section-grid {
                        grid-template-columns: 1fr !important;
                    }
                    .editor-panel {
                        width: 300px !important;
                    }
                    .plots-sidebar {
                        width: 220px !important;
                    }
                }

                /* Mobile bottom nav styling */
                .mobile-bottom-nav {
                    display: none;
                    position: fixed;
                    bottom: 0;
                    left: 0;
                    right: 0;
                    height: 60px;
                    background: var(--bg-panel);
                    border-top: 1px solid var(--border-color);
                    z-index: 500;
                    align-items: center;
                    justify-content: space-around;
                    padding: 0 8px;
                    backdrop-filter: blur(16px);
                    -webkit-backdrop-filter: blur(16px);
                }
                .mobile-bottom-nav button {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    gap: 2px;
                    padding: 6px 8px;
                    border: none;
                    background: transparent;
                    color: var(--text-muted);
                    font-size: 0.6rem;
                    font-weight: 600;
                    cursor: pointer;
                    border-radius: 8px;
                    transition: all 0.2s ease;
                    min-width: 52px;
                }
                .mobile-bottom-nav button.active {
                    color: var(--primary);
                    background: var(--primary-glow);
                }
                .mobile-bottom-nav button svg {
                    width: 20px;
                    height: 20px;
                }
            `}} />

            {/* Contact Owner Modal */}
            {contactModalOpen && selectedContactListing && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ background: 'var(--bg-panel)', padding: '24px', borderRadius: '8px', width: '90%', maxWidth: '400px', boxShadow: '0 10px 25px rgba(0,0,0,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--text-primary)' }}>Contact Owner</h3>
                            <button onClick={() => setContactModalOpen(false)} style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}><X size={20} /></button>
                        </div>
                        
                        <div style={{ background: 'var(--bg-main)', padding: '12px', borderRadius: '6px', marginBottom: '20px', border: '1px solid var(--border-color)' }}>
                            <p style={{ margin: '0 0 4px 0', fontWeight: 600, color: 'var(--text-primary)' }}>{selectedContactListing.contactName || 'Owner'}</p>
                            <p style={{ margin: '0 0 8px 0', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}><Phone size={14} /> {selectedContactListing.contactPhone || 'Not Provided'}</p>
                            <div style={{ padding: '8px', background: 'var(--bg-panel)', borderRadius: '4px', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                    <MapPin size={14} style={{ marginTop: '2px', flexShrink: 0 }} />
                                    <div>
                                        <strong style={{ color: 'var(--text-primary)' }}>Property Location:</strong><br/>
                                        {selectedContactListing.street}, {selectedContactListing.location}, {selectedContactListing.landmark}
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ padding: '12px', background: 'rgba(22, 163, 74, 0.1)', borderRadius: '6px', border: '1px solid #16a34a', color: 'var(--text-primary)', fontSize: '0.9rem', textAlign: 'center' }}>
                                <p style={{ margin: '0 0 8px 0', fontWeight: 600 }}>Direct Contact Available</p>
                                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-secondary)' }}>You can now directly contact the owner using the phone number provided above. No need to send an inquiry through us!</p>
                            </div>
                            <a 
                                href={`tel:${selectedContactListing.contactPhone}`}
                                className="btn-primary" 
                                style={{ marginTop: '8px', padding: '10px', textAlign: 'center', textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                            >
                                <Phone size={16} /> Call Owner
                            </a>
                        </div>
                    </div>
                </div>
            )}


        </div>
    );
}
