import React, { useState, useMemo } from 'react';
import { Upload, Users, Building2, Search, Download, AlertCircle, CheckCircle2, Copy } from 'lucide-react';

// Simple Alert component (replacing shadcn/ui)
const Alert = ({ children, className = '' }) => (
  <div className={`bg-blue-50 border border-blue-200 rounded-lg p-4 ${className}`}>
    {children}
  </div>
);

const AlertDescription = ({ children }) => (
  <div className="text-sm text-blue-800">{children}</div>
);

function App() {
  const [contacts, setContacts] = useState([]);
  const [uploadHistory, setUploadHistory] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('accounts');
  const [selectedAccount, setSelectedAccount] = useState(null);

  // Parse CSV with proper handling of quoted fields
  const parseCSV = (text) => {
    const lines = text.split('\n').filter(line => line.trim());
    if (lines.length === 0) return [];
    
    const parseLine = (line) => {
      const result = [];
      let current = '';
      let inQuotes = false;
      
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        const nextChar = line[i + 1];
        
        if (char === '"') {
          if (inQuotes && nextChar === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === ',' && !inQuotes) {
          result.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      result.push(current.trim());
      return result;
    };
    
    const headers = parseLine(lines[0]);
    const rows = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = parseLine(lines[i]);
      const row = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });
      rows.push(row);
    }
    
    return rows;
  };

  // Normalize contact data
  const normalizeContact = (row, source, listName) => {
    console.log('Raw row data:', row);
    
    const email = row.Email || row.email || row['Email Address'] || '';
    const phone = row.Phone || row.phone || row['Phone Number'] || row['Mobile Phone'] || '';
    const firstName = row['First Name'] || row.FirstName || row['first name'] || '';
    const lastName = row['Last Name'] || row.LastName || row['last name'] || '';
    
    const company = row['Company Name'] || row['company name'] || 
                    row['Account Name'] || row['account name'] || 
                    row.Company || row.company || 
                    row.Account || row.account || 
                    row.Organization || row.organization || '';
    
    const title = row.Title || row.title || row['Job Title'] || row['job title'] || 
                  row.Position || row.position || row.Role || row.role || 
                  row.Department || row.department || '';
    
    console.log('Mapped company:', company, '| Title:', title);
    
    return {
      id: `${email || phone}-${Date.now()}-${Math.random()}`,
      email: email.toLowerCase(),
      phone: phone.replace(/\D/g, ''),
      firstName,
      lastName,
      fullName: `${firstName} ${lastName}`.trim() || 'Unknown',
      company: company.trim(),
      title,
      source,
      listName,
      rawData: row,
      uploadDate: new Date().toISOString()
    };
  };

  // Handle file upload
  const handleFileUpload = (event, source) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target.result;
      const parsed = parseCSV(text);
      
      const normalized = parsed.map(row => 
        normalizeContact(row, source, file.name)
      );

      setContacts(prev => [...prev, ...normalized]);
      setUploadHistory(prev => [...prev, {
        fileName: file.name,
        source,
        count: normalized.length,
        date: new Date().toISOString()
      }]);
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  // Detect duplicates
  const contactsWithDuplicates = useMemo(() => {
    const emailMap = new Map();
    const phoneMap = new Map();
    
    contacts.forEach(contact => {
      if (contact.email) {
        if (!emailMap.has(contact.email)) {
          emailMap.set(contact.email, []);
        }
        emailMap.get(contact.email).push(contact);
      }
      
      if (contact.phone && contact.phone.length >= 10) {
        if (!phoneMap.has(contact.phone)) {
          phoneMap.set(contact.phone, []);
        }
        phoneMap.get(contact.phone).push(contact);
      }
    });

    return contacts.map(contact => {
      const emailDupes = contact.email ? emailMap.get(contact.email) || [] : [];
      const phoneDupes = contact.phone ? phoneMap.get(contact.phone) || [] : [];
      
      const allDupes = [...new Set([...emailDupes, ...phoneDupes])];
      const isDuplicate = allDupes.length > 1;
      const duplicateCount = allDupes.length;
      const listsAppearingIn = [...new Set(allDupes.map(d => d.listName))];
      
      return {
        ...contact,
        isDuplicate,
        duplicateCount,
        listsAppearingIn
      };
    });
  }, [contacts]);

  // Group by account
  const accounts = useMemo(() => {
    const accountMap = new Map();
    
    contactsWithDuplicates.forEach(contact => {
      const companyKey = contact.company.toLowerCase().trim();
      if (!companyKey) return;
      
      if (!accountMap.has(companyKey)) {
        accountMap.set(companyKey, {
          name: contact.company,
          contacts: [],
          uniqueContacts: new Set(),
          totalTouches: 0,
          lists: new Set(),
          lastActivity: null
        });
      }
      
      const account = accountMap.get(companyKey);
      account.contacts.push(contact);
      
      const uniqueId = contact.email || contact.phone;
      if (uniqueId) account.uniqueContacts.add(uniqueId);
      
      account.lists.add(contact.listName);
      
      const touches = parseInt(contact.rawData['Call Count'] || contact.rawData.Touches || 0);
      account.totalTouches += touches;
      
      const activityDate = contact.rawData['Last Call Date'] || contact.rawData['Last Activity'] || contact.uploadDate;
      if (!account.lastActivity || new Date(activityDate) > new Date(account.lastActivity)) {
        account.lastActivity = activityDate;
      }
    });
    
    return Array.from(accountMap.values()).map(acc => ({
      ...acc,
      uniqueContactCount: acc.uniqueContacts.size,
      totalContactCount: acc.contacts.length,
      listCount: acc.lists.size,
      lists: Array.from(acc.lists)
    })).sort((a, b) => b.uniqueContactCount - a.uniqueContactCount);
  }, [contactsWithDuplicates]);

  // Filter accounts
  const filteredAccounts = useMemo(() => {
    if (!searchTerm) return accounts;
    const term = searchTerm.toLowerCase();
    return accounts.filter(acc => 
      acc.name.toLowerCase().includes(term)
    );
  }, [accounts, searchTerm]);

  // Filter contacts
  const filteredContacts = useMemo(() => {
    if (!searchTerm) return contactsWithDuplicates;
    const term = searchTerm.toLowerCase();
    return contactsWithDuplicates.filter(contact =>
      contact.fullName.toLowerCase().includes(term) ||
      contact.email.toLowerCase().includes(term) ||
      contact.company.toLowerCase().includes(term)
    );
  }, [contactsWithDuplicates, searchTerm]);

  // Export deduplicated contacts
  const exportDeduplicated = () => {
    const seen = new Set();
    const unique = contactsWithDuplicates.filter(contact => {
      const key = contact.email || contact.phone;
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const csv = [
      ['First Name', 'Last Name', 'Email', 'Phone', 'Company', 'Title', 'Lists'].join(','),
      ...unique.map(c => [
        c.firstName,
        c.lastName,
        c.email,
        c.phone,
        c.company,
        c.title,
        c.listsAppearingIn.join('; ')
      ].map(field => `"${field}"`).join(','))
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deduplicated-contacts-${Date.now()}.csv`;
    a.click();
  };

  const stats = {
    totalContacts: contacts.length,
    uniqueContacts: contactsWithDuplicates.filter((c, i, arr) => 
      arr.findIndex(x => (x.email && x.email === c.email) || (x.phone && x.phone === c.phone)) === i
    ).length,
    duplicates: contactsWithDuplicates.filter(c => c.isDuplicate).length,
    accounts: accounts.length
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-6">
      <div className="max-w-7xl mx-auto">
        <div className="mb-8">
          <h1 className="text-4xl font-bold text-slate-900 mb-2">Xenon - BDR Command Center</h1>
          <p className="text-slate-600">Organize contacts, identify duplicates, and track account activity</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow-sm p-6 border-2 border-dashed border-slate-200 hover:border-blue-400 transition-colors">
            <label className="cursor-pointer block">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => handleFileUpload(e, 'PhoneBurner')}
                className="hidden"
              />
              <div className="flex items-center justify-center flex-col">
                <Upload className="w-12 h-12 text-blue-500 mb-3" />
                <h3 className="font-semibold text-lg mb-1">Upload PhoneBurner CSV</h3>
                <p className="text-sm text-slate-500">Click to upload calling list</p>
              </div>
            </label>
          </div>

          <div className="bg-white rounded-lg shadow-sm p-6 border-2 border-dashed border-slate-200 hover:border-purple-400 transition-colors">
            <label className="cursor-pointer block">
              <input
                type="file"
                accept=".csv"
                onChange={(e) => handleFileUpload(e, 'Apollo')}
                className="hidden"
              />
              <div className="flex items-center justify-center flex-col">
                <Upload className="w-12 h-12 text-purple-500 mb-3" />
                <h3 className="font-semibold text-lg mb-1">Upload Apollo CSV</h3>
                <p className="text-sm text-slate-500">Click to upload sequence/list</p>
              </div>
            </label>
          </div>
        </div>

        {uploadHistory.length > 0 && (
          <div className="bg-white rounded-lg shadow-sm p-4 mb-6">
            <h3 className="font-semibold mb-3 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-green-500" />
              Upload History
            </h3>
            <div className="space-y-2">
              {uploadHistory.map((upload, idx) => (
                <div key={idx} className="flex items-center justify-between text-sm bg-slate-50 p-3 rounded">
                  <div className="flex items-center gap-3">
                    <span className={`px-2 py-1 rounded text-xs font-medium ${
                      upload.source === 'PhoneBurner' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                    }`}>
                      {upload.source}
                    </span>
                    <span className="font-medium">{upload.fileName}</span>
                  </div>
                  <span className="text-slate-500">{upload.count} contacts</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {contacts.length > 0 && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
              <div className="bg-white rounded-lg shadow-sm p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Total Contacts</p>
                    <p className="text-3xl font-bold text-slate-900">{stats.totalContacts}</p>
                  </div>
                  <Users className="w-10 h-10 text-blue-500 opacity-20" />
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Unique Contacts</p>
                    <p className="text-3xl font-bold text-green-600">{stats.uniqueContacts}</p>
                  </div>
                  <CheckCircle2 className="w-10 h-10 text-green-500 opacity-20" />
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Duplicates</p>
                    <p className="text-3xl font-bold text-orange-600">{stats.duplicates}</p>
                  </div>
                  <Copy className="w-10 h-10 text-orange-500 opacity-20" />
                </div>
              </div>

              <div className="bg-white rounded-lg shadow-sm p-6">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-slate-600 mb-1">Accounts</p>
                    <p className="text-3xl font-bold text-purple-600">{stats.accounts}</p>
                  </div>
                  <Building2 className="w-10 h-10 text-purple-500 opacity-20" />
                </div>
              </div>
            </div>

            <div className="bg-white rounded-lg shadow-sm p-4 mb-6">
              <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
                <div className="flex gap-2 w-full md:w-auto">
                  <button
                    onClick={() => setViewMode('accounts')}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                      viewMode === 'accounts' 
                        ? 'bg-blue-500 text-white' 
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Building2 className="w-4 h-4" />
                    Accounts View
                  </button>
                  <button
                    onClick={() => setViewMode('contacts')}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors flex items-center gap-2 ${
                      viewMode === 'contacts' 
                        ? 'bg-blue-500 text-white' 
                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    Contacts View
                  </button>
                </div>

                <div className="flex gap-2 w-full md:w-auto">
                  <div className="relative flex-1 md:flex-initial">
                    <Search className="w-5 h-5 absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="w-full md:w-64 pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <button
                    onClick={exportDeduplicated}
                    className="px-4 py-2 bg-green-500 text-white rounded-lg font-medium hover:bg-green-600 transition-colors flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    Export Clean
                  </button>
                </div>
              </div>
            </div>

            {viewMode === 'accounts' && (
              <div className="bg-white rounded-lg shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Company
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Unique Contacts
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Total Records
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Lists
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Total Touches
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Last Activity
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                      {filteredAccounts.map((account, idx) => (
                        <tr 
                          key={idx} 
                          className="hover:bg-slate-50 cursor-pointer transition-colors"
                          onClick={() => setSelectedAccount(account)}
                        >
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{account.name}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="text-2xl font-bold text-blue-600">{account.uniqueContactCount}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-slate-600">
                            {account.totalContactCount}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="px-2 py-1 bg-slate-100 text-slate-700 rounded text-sm">
                              {account.listCount} lists
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className="text-lg font-semibold text-green-600">{account.totalTouches}</span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500">
                            {account.lastActivity ? new Date(account.lastActivity).toLocaleDateString() : 'N/A'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {viewMode === 'contacts' && (
              <div className="bg-white rounded-lg shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead className="bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Name
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Company
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Email
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Phone
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Source
                        </th>
                        <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 uppercase tracking-wider">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="bg-white divide-y divide-slate-200">
                      {filteredContacts.map((contact, idx) => (
                        <tr key={idx} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{contact.fullName}</div>
                            <div className="text-sm text-slate-500">{contact.title}</div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-slate-700">
                            {contact.company}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                            {contact.email}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-600">
                            {contact.phone}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <span className={`px-2 py-1 rounded text-xs font-medium ${
                              contact.source === 'PhoneBurner' 
                                ? 'bg-blue-100 text-blue-700' 
                                : 'bg-purple-100 text-purple-700'
                            }`}>
                              {contact.source}
                            </span>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            {contact.isDuplicate ? (
                              <div className="flex flex-col gap-1">
                                <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded text-xs font-medium inline-flex items-center gap-1">
                                  <AlertCircle className="w-3 h-3" />
                                  Duplicate ({contact.duplicateCount}x)
                                </span>
                                <span className="text-xs text-slate-500">
                                  {contact.listsAppearingIn.length} lists
                                </span>
                              </div>
                            ) : (
                              <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-medium inline-flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                Unique
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {selectedAccount && (
              <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4 z-50" onClick={() => setSelectedAccount(null)}>
                <div className="bg-white rounded-lg max-w-4xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
                  <div className="p-6 border-b border-slate-200 sticky top-0 bg-white">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-2xl font-bold text-slate-900">{selectedAccount.name}</h2>
                        <p className="text-slate-600 mt-1">
                          {selectedAccount.uniqueContactCount} unique contacts • {selectedAccount.totalTouches} total touches
                        </p>
                      </div>
                      <button 
                        onClick={() => setSelectedAccount(null)}
                        className="text-slate-400 hover:text-slate-600"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  
                  <div className="p-6">
                    <h3 className="font-semibold text-lg mb-4">All Contacts at {selectedAccount.name}</h3>
                    <div className="space-y-3">
                      {selectedAccount.contacts.map((contact, idx) => (
                        <div key={idx} className="bg-slate-50 p-4 rounded-lg">
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <div className="font-medium text-slate-900">{contact.fullName}</div>
                              <div className="text-sm text-slate-600 mt-1">{contact.title}</div>
                              <div className="flex gap-4 mt-2 text-sm text-slate-500">
                                <span>📧 {contact.email}</span>
                                <span>📱 {contact.phone}</span>
                              </div>
                              <div className="mt-2">
                                <span className="text-xs text-slate-500">Found in: {contact.listName}</span>
                              </div>
                            </div>
                            <div className="flex flex-col gap-2 items-end">
                              <span className={`px-2 py-1 rounded text-xs font-medium ${
                                contact.source === 'PhoneBurner' 
                                  ? 'bg-blue-100 text-blue-700' 
                                  : 'bg-purple-100 text-purple-700'
                              }`}>
                                {contact.source}
                              </span>
                              {contact.isDuplicate && (
                                <span className="px-2 py-1 bg-orange-100 text-orange-700 rounded text-xs font-medium">
                                  Duplicate
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {contacts.length === 0 && (
          <div className="bg-white rounded-lg shadow-sm p-12 text-center">
            <Users className="w-16 h-16 text-slate-300 mx-auto mb-4" />
            <h3 className="text-xl font-semibold text-slate-900 mb-2">No Data Yet</h3>
            <p className="text-slate-600 mb-6">Upload your first CSV file from PhoneBurner or Apollo to get started</p>
            <Alert className="max-w-2xl mx-auto">
              <AlertCircle className="h-4 w-4 inline mr-2" />
              <AlertDescription>
                <strong>Tip:</strong> Export your calling lists from PhoneBurner and your sequences from Apollo. 
                Upload them here to see duplicate contacts, account rollups, and consolidated touch tracking.
              </AlertDescription>
            </Alert>
          </div>
        )}
      </div>
    </div>
  );
}

export default App;
