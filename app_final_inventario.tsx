import React, { useState, useMemo, useEffect } from 'react';
import { 
  LayoutDashboard, 
  PackageSearch, 
  ArrowRightLeft, 
  AlertCircle, 
  Search, 
  ArrowUpRight, 
  ArrowDownRight,
  User,
  Bell,
  RefreshCw,
  DollarSign,
  Coins,
  ChefHat,
  Loader2,
  Edit2,
  Lock,
  LogOut
} from 'lucide-react';

// === CONEXIÓN CON TU GOOGLE SHEETS ===
const API_URL = "https://script.google.com/macros/s/AKfycbwfOJPkrbTGnt3ZlglEDFaKIYlthZHCzGA3pHAxZbSC0M7IMh1L6XLXZ3CIpbVRqsKg/exec";

// === SISTEMA DE USUARIOS Y SEGURIDAD (Puedes cambiar estos datos) ===
const VALID_USERS = [
  { id: 1, name: 'Administrador', pin: '1234', role: 'admin' },
  { id: 2, name: 'Caja Principal', pin: '0000', role: 'user' },
  { id: 3, name: 'Chef Pizzería', pin: '8888', role: 'user' },
  { id: 4, name: 'Barra / Bebidas', pin: '5555', role: 'user' }
];

export default function App() {
  // === ESTADO DE AUTENTICACIÓN ===
  const [loggedUser, setLoggedUser] = useState(null);
  const [loginPin, setLoginPin] = useState('');
  const [loginError, setLoginError] = useState('');

  // === ESTADOS DE LA APP ===
  const [activeTab, setActiveTab] = useState('inventory');
  const [selectedArea, setSelectedArea] = useState('TODAS');
  const [searchQuery, setSearchQuery] = useState('');
  
  const [inventory, setInventory] = useState([]);
  const [recipes, setRecipes] = useState([]);
  const [transactions, setTransactions] = useState([]); 
  
  const [exchangeRate, setExchangeRate] = useState(36.50); 
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [tempRate, setTempRate] = useState('');
  
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [movType, setMovType] = useState('VENTA'); 
  const [movItemId, setMovItemId] = useState('');
  const [movQty, setMovQty] = useState('');
  const [movCost, setMovCost] = useState('');

  const areas = ['TODAS', 'BEBIDAS', 'PIZZERIA', 'BARRA', 'REPOSTERIA', 'DESECHABLES', 'ASEO'];

  // === LÓGICA DE INICIO DE SESIÓN ===
  const handleLogin = (e) => {
    e.preventDefault();
    const user = VALID_USERS.find(u => u.pin === loginPin);
    if (user) {
      setLoggedUser(user);
      setLoginError('');
      setLoginPin('');
      fetchData(); // Cargar datos solo después de iniciar sesión
    } else {
      setLoginError('PIN incorrecto. Intenta de nuevo.');
      setLoginPin('');
    }
  };

  const handleLogout = () => {
    setLoggedUser(null);
    setInventory([]); // Limpiar memoria por seguridad
  };

  // === 1. CARGAR DATOS DESDE GOOGLE SHEETS ===
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(API_URL, { redirect: 'follow' });
      const data = await response.json();
      
      setInventory(data.inventario || []);
      setRecipes(data.recetas || []);
      
      const tasaConfig = (data.config || []).find(c => c.Parametro === 'TASA_BCV');
      if (tasaConfig) {
        setExchangeRate(parseFloat(tasaConfig.Valor));
        setTempRate(parseFloat(tasaConfig.Valor));
      }

    } catch (err) {
      console.error("Error de conexión:", err);
      setError("Error de Red al conectar con Google Sheets.");
    } finally {
      setLoading(false);
    }
  };

  // Lógica Visual y Utilidades
  const getStatusColor = (item) => {
    if (item.Tipo === 'FINAL') return 'bg-purple-500'; 
    if (item.Stock <= item.MinStock * 0.5) return 'bg-red-500';
    if (item.Stock <= item.MinStock * 1.2) return 'bg-yellow-500';
    return 'bg-emerald-500';
  };

  const formatMoney = (amount) => {
    const num = parseFloat(amount) || 0;
    return num.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const filteredInventory = useMemo(() => {
    return inventory.filter(item => {
      const matchArea = selectedArea === 'TODAS' || item.Area === selectedArea;
      const matchSearch = (item.Nombre || '').toLowerCase().includes(searchQuery.toLowerCase()) || 
                          (item.Codigo || '').toLowerCase().includes(searchQuery.toLowerCase());
      return matchArea && matchSearch;
    });
  }, [inventory, selectedArea, searchQuery]);

  const lowStockItems = inventory.filter(item => item.Tipo !== 'FINAL' && item.Stock <= item.MinStock * 1.2);

  // === ACTUALIZAR TASA DE CAMBIO ===
  const handleUpdateRate = async () => {
    if (loggedUser.role !== 'admin') {
      alert("Solo los administradores pueden cambiar la tasa de cambio.");
      return;
    }

    const newRate = parseFloat(tempRate);
    if (isNaN(newRate) || newRate <= 0) return alert("Ingresa una tasa válida.");

    setLoading(true);
    const payload = { tipo_operacion: 'ACTUALIZAR_TASA', nueva_tasa: newRate };

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        redirect: 'follow'
      });
      const result = await response.json();
      if (result.status === 'success') {
        setExchangeRate(newRate);
        setIsEditingRate(false);
        alert("Tasa de cambio actualizada correctamente.");
      } else {
        alert("Error al actualizar la tasa: " + result.message);
      }
    } catch (err) {
      alert("Error de conexión al actualizar la tasa.");
    } finally {
      setLoading(false);
    }
  };

  // === 2. ENVIAR DATOS A GOOGLE SHEETS ===
  const handleMovementSubmit = async (e) => {
    e.preventDefault();
    if (!movItemId || !movQty || isNaN(movQty)) return;

    const qty = parseFloat(movQty);
    const targetItem = inventory.find(i => String(i.ID) === String(movItemId));
    if (!targetItem) return;

    let itemsToUpdate = []; 
    let newCost = targetItem.CostoUSD;

    if (movType === 'ENTRADA') {
      newCost = movCost && !isNaN(movCost) ? parseFloat(movCost) : targetItem.CostoUSD;
      itemsToUpdate.push({ id: targetItem.ID, nuevoStock: targetItem.Stock + qty, nuevoCosto: newCost });
    } 
    else if (movType === 'PREPARACION' || movType === 'VENTA') {
      if (movType === 'VENTA' && targetItem.Tipo !== 'FINAL') {
        if (targetItem.Stock < qty) return alert(`No hay suficiente stock de ${targetItem.Nombre}`);
        itemsToUpdate.push({ id: targetItem.ID, nuevoStock: targetItem.Stock - qty });
      } else {
        const itemRecipe = recipes.filter(r => String(r.ID_Producto_Resultado) === String(targetItem.ID));
        if (itemRecipe.length === 0 && targetItem.Tipo === 'FINAL') {
             return alert(`Error: El producto ${targetItem.Nombre} no tiene receta configurada.`);
        }
        for (let ing of itemRecipe) {
          const ingredientItem = inventory.find(i => String(i.ID) === String(ing.ID_Ingrediente));
          const totalNeeded = ing.Cantidad_Necesaria * qty;
          if (!ingredientItem || ingredientItem.Stock < totalNeeded) {
            return alert(`Stock insuficiente de ${ingredientItem?.Nombre || 'un ingrediente'}.`);
          }
          itemsToUpdate.push({ id: ingredientItem.ID, nuevoStock: ingredientItem.Stock - totalNeeded });
        }
        if (movType === 'PREPARACION') {
          itemsToUpdate.push({ id: targetItem.ID, nuevoStock: targetItem.Stock + qty });
        }
      }
    }

    const payload = {
      tipo_operacion: 'MOVIMIENTO',
      transaccion: {
        fecha: new Date().toLocaleString(),
        tipo: movType,
        id_producto: targetItem.ID,
        cantidad: qty,
        usuario: loggedUser.name // AQUÍ SE REGISTRA QUIÉN HIZO EL MOVIMIENTO
      },
      actualizaciones: itemsToUpdate
    };

    setLoading(true);
    
    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        redirect: 'follow'
      });
      const result = await response.json();
      
      if (result.status === 'success') {
        alert(`Éxito: Operación registrada correctamente.`);
        await fetchData();
        setTransactions([{
          id: Date.now(),
          date: new Date().toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}),
          item: targetItem.Nombre,
          type: movType,
          qty: qty
        }, ...transactions]);

        setMovItemId(''); setMovQty(''); setMovCost(''); setActiveTab('inventory');
      } else {
        alert("Error del servidor: " + result.message);
      }
    } catch (err) {
      alert("Problema de conexión. Recargando inventario...");
      await fetchData();
    } finally {
      setLoading(false);
    }
  };

  const getSelectableItems = () => {
    if (movType === 'ENTRADA') return inventory.filter(i => i.Tipo === 'MATERIA_PRIMA' || i.Tipo === 'INTERMEDIO');
    if (movType === 'PREPARACION') return inventory.filter(i => i.Tipo === 'INTERMEDIO');
    if (movType === 'VENTA') return inventory.filter(i => i.Tipo === 'FINAL' || i.Tipo === 'MATERIA_PRIMA');
    return inventory;
  };

  // === RENDER DE LA PANTALLA DE ACCESO (LOGIN) ===
  if (!loggedUser) {
    return (
      <div className="min-h-screen bg-gray-900 flex justify-center items-center p-4 font-sans">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-8 animate-in fade-in zoom-in duration-300">
          <div className="flex justify-center mb-6">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center">
              <Lock size={32} />
            </div>
          </div>
          <h1 className="text-2xl font-black text-center text-gray-800 mb-2">Acceso al Sistema</h1>
          <p className="text-center text-gray-500 text-sm mb-8">Ingresa tu PIN de seguridad para continuar</p>
          
          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <input 
                type="password" 
                maxLength={4}
                value={loginPin}
                onChange={(e) => setLoginPin(e.target.value.replace(/\D/g, ''))}
                placeholder="****" 
                className="w-full bg-gray-50 border-2 border-gray-200 text-center tracking-[1em] text-gray-800 rounded-2xl px-4 py-4 text-2xl font-black focus:border-emerald-500 focus:ring-0 outline-none transition-colors"
                autoFocus
              />
            </div>
            {loginError && <p className="text-red-500 text-sm text-center font-bold">{loginError}</p>}
            <button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-4 rounded-xl shadow-lg shadow-emerald-200 transition-all">
              Ingresar
            </button>
          </form>
          <div className="mt-6 text-center">
            <p className="text-xs text-gray-400">Pines de prueba: 1234 (Admin), 0000 (Caja)</p>
          </div>
        </div>
      </div>
    );
  }

  // === RENDER DE LA APP PRINCIPAL ===
  return (
    <div className="min-h-screen bg-gray-900 flex justify-center items-center p-0 md:p-4 font-sans">
      <div className="w-full h-[100dvh] md:h-[850px] max-w-md bg-gray-50 flex flex-col md:rounded-3xl shadow-2xl overflow-hidden relative">
        
        {/* Header Modificado con nombre de usuario */}
        <div className="bg-emerald-700 text-white px-5 pt-10 pb-4 flex justify-between items-center shadow-md z-10">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">Smart Inventory</h1>
              {loading && <Loader2 className="animate-spin text-emerald-300" size={16} />}
            </div>
            <p className="text-emerald-200 text-xs mt-1 flex items-center gap-1">
              <User size={12} /> {loggedUser.name} ({loggedUser.role})
            </p>
          </div>
          <div className="flex gap-3">
            <button onClick={fetchData} className="p-2 bg-emerald-600 rounded-full hover:bg-emerald-500 relative" title="Sincronizar">
              <RefreshCw size={18} className={loading ? "animate-spin" : ""} />
            </button>
            <button onClick={handleLogout} className="p-2 bg-red-500/20 text-red-100 rounded-full hover:bg-red-500" title="Cerrar Sesión">
              <LogOut size={18} />
            </button>
          </div>
        </div>

        {/* Área de Contenido */}
        <div className="flex-1 overflow-y-auto pb-24 hide-scrollbar">
          
          {loading && inventory.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full gap-4">
              <Loader2 className="animate-spin text-emerald-500" size={40} />
              <p className="text-gray-500 font-medium">Cargando inventario...</p>
            </div>
          ) : error && inventory.length === 0 ? (
             <div className="flex flex-col items-center justify-center h-full gap-4 p-6 text-center">
              <AlertCircle className="text-red-500" size={48} />
              <p className="text-gray-700 font-medium">{error}</p>
              <button onClick={fetchData} className="bg-emerald-600 px-6 py-2 rounded-xl text-white font-bold mt-4">Reintentar</button>
            </div>
          ) : (
            <>
              {/* DASHBOARD */}
              {activeTab === 'dashboard' && (
                <div className="p-5 space-y-5 animate-in fade-in duration-300">
                  <div className="bg-gradient-to-r from-emerald-800 to-teal-700 p-5 rounded-2xl shadow-lg text-white">
                    <div className="flex justify-between items-start mb-2">
                      <div className="flex items-center gap-2">
                        <RefreshCw size={18} className="text-emerald-200" />
                        <h3 className="text-sm font-medium text-emerald-100">Tasa de Cambio (BCV)</h3>
                      </div>
                      {loggedUser.role === 'admin' && (
                        <button onClick={() => setIsEditingRate(!isEditingRate)} className="text-xs bg-emerald-600/50 px-2 py-1 rounded hover:bg-emerald-500 transition flex items-center gap-1">
                          {isEditingRate ? 'Cancelar' : <><Edit2 size={12}/> Editar</>}
                        </button>
                      )}
                    </div>
                    
                    {isEditingRate ? (
                      <div className="flex gap-2 mt-3">
                        <input 
                          type="number" step="0.01" value={tempRate} onChange={(e) => setTempRate(e.target.value)}
                          className="flex-1 bg-white text-gray-900 rounded-lg px-3 py-2 text-lg font-bold outline-none"
                        />
                        <button onClick={handleUpdateRate} disabled={loading} className="bg-green-500 text-white font-bold px-4 rounded-lg">Guardar</button>
                      </div>
                    ) : (
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-3xl font-black">Bs. {formatMoney(exchangeRate)}</span>
                        <span className="text-sm text-emerald-200">/ USD</span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center text-center">
                       <div className="w-10 h-10 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mb-2"><Coins size={20} /></div>
                       <p className="text-xs text-gray-500 font-medium">Inversión Actual</p>
                       <h3 className="text-lg font-bold text-gray-800">${formatMoney(inventory.reduce((acc, item) => item.Tipo !== 'FINAL' ? acc + (item.Stock * (item.CostoUSD || 0)) : acc, 0))}</h3>
                    </div>
                    <div className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center text-center">
                      <div className="w-10 h-10 bg-red-50 text-red-600 rounded-full flex items-center justify-center mb-2"><AlertCircle size={20} /></div>
                      <p className="text-xs text-gray-500 font-medium">Alertas de Stock</p>
                      <h3 className="text-2xl font-bold text-gray-800">{lowStockItems.length}</h3>
                    </div>
                  </div>
                </div>
              )}

              {/* INVENTARIO */}
              {activeTab === 'inventory' && (
                <div className="animate-in fade-in duration-300 flex flex-col h-full">
                  <div className="bg-white p-4 shadow-sm z-10 sticky top-0">
                    <div className="relative mb-3">
                      <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                      <input 
                        type="text" placeholder="Buscar producto..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                        className="w-full bg-gray-100 border-none rounded-xl py-2 pl-10 pr-4 text-sm focus:ring-2 focus:ring-emerald-500 outline-none"
                      />
                    </div>
                    <div className="flex overflow-x-auto hide-scrollbar gap-2 pb-1">
                      {areas.map(area => (
                        <button 
                          key={area} onClick={() => setSelectedArea(area)}
                          className={`whitespace-nowrap px-4 py-1.5 rounded-full text-xs font-bold transition-colors ${selectedArea === area ? 'bg-emerald-700 text-white' : 'bg-gray-100 text-gray-600'}`}
                        >
                          {area}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="p-4 space-y-3">
                    {filteredInventory.map(item => (
                      <div key={item.ID} className="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex flex-col gap-3">
                        <div className="flex justify-between items-start">
                          <div className="flex gap-3">
                            <div className={`mt-1.5 w-2.5 h-2.5 rounded-full ${getStatusColor(item)} flex-shrink-0`}></div>
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <span className="text-[10px] bg-gray-100 px-2 py-0.5 rounded text-gray-500 font-mono">{item.Codigo}</span>
                                <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase
                                  ${item.Tipo === 'MATERIA_PRIMA' ? 'bg-blue-100 text-blue-700' : item.Tipo === 'INTERMEDIO' ? 'bg-amber-100 text-amber-700' : 'bg-purple-100 text-purple-700'}`}>
                                  {(item.Tipo || 'DESCONOCIDO').replace('_', ' ')}
                                </span>
                              </div>
                              <h4 className="text-sm font-bold text-gray-800 leading-tight">{item.Nombre}</h4>
                            </div>
                          </div>
                          
                          {item.Tipo !== 'FINAL' ? (
                            <div className="text-right">
                              <p className={`text-lg font-black leading-none ${item.Stock <= item.MinStock * 1.2 ? 'text-red-600' : 'text-gray-800'}`}>
                                {item.Stock % 1 !== 0 ? parseFloat(item.Stock).toFixed(2) : item.Stock}
                              </p>
                              <p className="text-[10px] text-gray-500 font-bold">{item.Unidad}</p>
                            </div>
                          ) : (
                             <div className="text-right text-[10px] text-gray-400 font-medium italic mt-1">Bajo pedido</div>
                          )}
                        </div>

                        {(loggedUser.role === 'admin' || item.Tipo !== 'FINAL') && (
                          <div className="bg-gray-50 rounded-lg p-2.5 flex justify-between items-center border border-gray-100">
                            <div className="flex items-center gap-1.5 text-gray-500">
                              <DollarSign size={14} className="text-emerald-600" />
                              <span className="text-xs font-medium">Costo Base</span>
                            </div>
                            <div className="flex flex-col items-end">
                              <span className="text-sm font-black text-gray-800">${formatMoney(item.CostoUSD)}</span>
                              <span className="text-xs font-bold text-gray-500">Bs. {formatMoney((item.CostoUSD || 0) * exchangeRate)}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* OPERAR */}
              {activeTab === 'movements' && (
                <div className="p-5 animate-in fade-in duration-300">
                  <div className="bg-white rounded-3xl shadow-sm border border-gray-100 p-6 relative">
                    
                    {loading && (
                       <div className="absolute inset-0 bg-white/80 z-10 flex flex-col items-center justify-center rounded-3xl backdrop-blur-sm">
                          <Loader2 className="animate-spin text-emerald-600 mb-2" size={32} />
                          <p className="text-sm font-bold text-gray-700">Sincronizando...</p>
                       </div>
                    )}

                    <h2 className="text-lg font-bold text-gray-800 mb-2 text-center">Registrar Operación</h2>
                    
                    <form onSubmit={handleMovementSubmit} className="space-y-5">
                      <div className="flex bg-gray-100 p-1 rounded-xl">
                        <button type="button" onClick={() => setMovType('ENTRADA')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${movType === 'ENTRADA' ? 'bg-white text-emerald-600 shadow-sm' : 'text-gray-500'}`}>Compra</button>
                        <button type="button" onClick={() => setMovType('PREPARACION')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${movType === 'PREPARACION' ? 'bg-white text-amber-600 shadow-sm' : 'text-gray-500'}`}>Cocina</button>
                        <button type="button" onClick={() => setMovType('VENTA')} className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all ${movType === 'VENTA' ? 'bg-white text-purple-600 shadow-sm' : 'text-gray-500'}`}>Venta</button>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1">Seleccionar Ítem</label>
                        <select required value={movItemId} onChange={(e) => setMovItemId(e.target.value)} className="w-full bg-gray-50 border border-gray-200 text-gray-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-emerald-500 outline-none">
                          <option value="">-- Buscar --</option>
                          {getSelectableItems().map(item => (
                            <option key={item.ID} value={item.ID}>
                               {item.Nombre} {item.Tipo !== 'FINAL' ? `(Disp: ${item.Stock})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-bold text-gray-700 mb-1">Cantidad / Porciones</label>
                        <input type="number" step="0.01" required min="0.01" value={movQty} onChange={(e) => setMovQty(e.target.value)} placeholder="Ej. 1" className="w-full bg-gray-50 border border-gray-200 text-gray-800 rounded-xl px-4 py-3 text-lg font-bold focus:ring-2 focus:ring-emerald-500 outline-none" />
                      </div>

                      {movType === 'ENTRADA' && (
                        <div className="animate-in fade-in slide-in-from-top-2">
                          <label className="block text-sm font-bold text-gray-700 mb-1">Costo de Compra (USD)</label>
                          <div className="relative">
                            <DollarSign className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" size={18} />
                            <input type="number" step="0.01" min="0" value={movCost} onChange={(e) => setMovCost(e.target.value)} placeholder="Vacío = Mantiene costo" className="w-full bg-gray-50 border border-gray-200 text-gray-800 rounded-xl pl-10 pr-4 py-3 text-lg font-bold focus:ring-2 focus:ring-emerald-500 outline-none" />
                          </div>
                        </div>
                      )}

                      <button disabled={loading} type="submit" className={`w-full py-3.5 rounded-xl text-white font-bold text-sm shadow-lg transition-colors mt-4
                        ${movType === 'ENTRADA' ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-200' : movType === 'PREPARACION' ? 'bg-amber-500 hover:bg-amber-600 shadow-amber-200' : 'bg-purple-600 hover:bg-purple-700 shadow-purple-200'}`}>
                        Confirmar {movType}
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Barra Inferior */}
        <div className="absolute bottom-0 w-full bg-white border-t border-gray-100 flex justify-around items-center h-20 pb-4 pt-2 shadow-[0_-4px_20px_rgba(0,0,0,0.05)] z-20">
          <button onClick={() => setActiveTab('dashboard')} className={`flex flex-col items-center gap-1 w-20 ${activeTab === 'dashboard' ? 'text-emerald-600' : 'text-gray-400 hover:text-gray-600'}`}>
            <LayoutDashboard size={24} strokeWidth={activeTab === 'dashboard' ? 2.5 : 2} />
            <span className="text-[10px] font-bold">Resumen</span>
          </button>
          <button onClick={() => setActiveTab('inventory')} className={`flex flex-col items-center gap-1 w-20 ${activeTab === 'inventory' ? 'text-emerald-600' : 'text-gray-400 hover:text-gray-600'}`}>
            <PackageSearch size={24} strokeWidth={activeTab === 'inventory' ? 2.5 : 2} />
            <span className="text-[10px] font-bold">Inventario</span>
          </button>
          <button onClick={() => setActiveTab('movements')} className={`flex flex-col items-center gap-1 w-20 ${activeTab === 'movements' ? 'text-emerald-600' : 'text-gray-400 hover:text-gray-600'}`}>
            <div className={`p-3 rounded-full -mt-6 shadow-lg text-white ${activeTab === 'movements' ? 'bg-emerald-700' : 'bg-emerald-500'}`}>
              <ArrowRightLeft size={24} strokeWidth={2.5} />
            </div>
            <span className="text-[10px] font-bold">Operar</span>
          </button>
        </div>
      </div>

      <style dangerouslySetInnerHTML={{__html: `
        .hide-scrollbar::-webkit-scrollbar { display: none; }
        .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}} />
    </div>
  );
}