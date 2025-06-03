import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

interface Lecturer {
    id: string;
    name: string;
    email: string;
    department?: string;
}

interface LecturerSearchModalProps {
    visible: boolean;
    onClose: () => void;
    onSelect: (lecturer: Lecturer) => void;
}

export function LecturerSearchModal({ visible, onClose, onSelect }: LecturerSearchModalProps) {
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [results, setResults] = useState<Lecturer[]>([]);
    const [showNewLecturerForm, setShowNewLecturerForm] = useState(false);
    const [newLecturerEmail, setNewLecturerEmail] = useState('');
    const [error, setError] = useState<string | null>(null);

    // TODO: Replace with actual API call
    const searchLecturers = async (query: string) => {
        setIsSearching(true);
        try {
            // Simulate API call
            await new Promise(resolve => setTimeout(resolve, 1000));
            const mockResults: Lecturer[] = [
                {
                    id: '1',
                    name: 'Dr. John Smith',
                    email: 'john.smith@university.edu',
                    department: 'Computer Science'
                },
                {
                    id: '2',
                    name: 'Prof. Jane Doe',
                    email: 'jane.doe@university.edu',
                    department: 'Mathematics'
                }
            ].filter(l => 
                l.name.toLowerCase().includes(query.toLowerCase()) ||
                l.email.toLowerCase().includes(query.toLowerCase())
            );
            setResults(mockResults);
        } catch (err) {
            setError('Failed to search lecturers. Please try again.');
        } finally {
            setIsSearching(false);
        }
    };

    const handleSearch = (text: string) => {
        setSearchQuery(text);
        if (text.length >= 2) {
            searchLecturers(text);
        } else {
            setResults([]);
        }
    };

    // TODO: Replace with actual API call
    const handleAddNewLecturer = async () => {
        if (!newLecturerEmail) {
            setError('Email is required');
            return;
        }
        if (!newLecturerEmail.includes('@')) {
            setError('Please enter a valid email address');
            return;
        }

        setIsSearching(true);
        try {
            // Simulate API call
            await new Promise(resolve => setTimeout(resolve, 1000));
            
            const newLecturer: Lecturer = {
                id: Date.now().toString(),
                name: newLecturerEmail.split('@')[0].replace('.', ' '),
                email: newLecturerEmail,
            };
            
            onSelect(newLecturer);
            onClose();
        } catch (err) {
            setError('Failed to add lecturer. Please try again.');
        } finally {
            setIsSearching(false);
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="slide"
            onRequestClose={onClose}
        >
            <View style={styles.modalContainer}>
                <View style={styles.modalContent}>
                    <View style={styles.header}>
                        <Text style={styles.headerText}>Search Lecturer</Text>
                        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
                            <Ionicons name="close" size={24} color="#ffffff" />
                        </TouchableOpacity>
                    </View>

                    <View style={styles.searchContainer}>
                        <View style={styles.searchInputContainer}>
                            <Ionicons name="search" size={20} color="#9ca3af" />
                            <TextInput
                                style={styles.searchInput}
                                value={searchQuery}
                                onChangeText={handleSearch}
                                placeholder="Search by name or email"
                                placeholderTextColor="#9ca3af"
                                autoCapitalize="none"
                                autoCorrect={false}
                            />
                        </View>
                    </View>

                    <ScrollView style={styles.resultsContainer}>
                        {isSearching ? (
                            <View style={styles.loadingContainer}>
                                <ActivityIndicator color="#00ffd0" />
                                <Text style={styles.loadingText}>Searching...</Text>
                            </View>
                        ) : results.length > 0 ? (
                            <>
                                <Text style={styles.resultsTitle}>Existing Lecturers</Text>
                                {results.map((lecturer) => (
                                    <TouchableOpacity
                                        key={lecturer.id}
                                        style={styles.lecturerItem}
                                        onPress={() => {
                                            onSelect(lecturer);
                                            onClose();
                                        }}
                                    >
                                        <View style={styles.lecturerAvatar}>
                                            <Text style={styles.avatarText}>
                                                {lecturer.name.charAt(0).toUpperCase()}
                                            </Text>
                                        </View>
                                        <View style={styles.lecturerInfo}>
                                            <Text style={styles.lecturerName}>{lecturer.name}</Text>
                                            <Text style={styles.lecturerEmail}>{lecturer.email}</Text>
                                            {lecturer.department && (
                                                <Text style={styles.lecturerDepartment}>{lecturer.department}</Text>
                                            )}
                                        </View>
                                    </TouchableOpacity>
                                ))}
                            </>
                        ) : searchQuery.length >= 2 ? (
                            <View style={styles.noResults}>
                                <Text style={styles.noResultsText}>No lecturers found</Text>
                                <TouchableOpacity
                                    style={styles.addNewButton}
                                    onPress={() => setShowNewLecturerForm(true)}
                                >
                                    <Ionicons name="add-circle-outline" size={24} color="#00ffd0" />
                                    <Text style={styles.addNewButtonText}>Add New Lecturer</Text>
                                </TouchableOpacity>
                            </View>
                        ) : (
                            <Text style={styles.searchPrompt}>
                                Enter at least 2 characters to search
                            </Text>
                        )}
                    </ScrollView>

                    {showNewLecturerForm && (
                        <View style={styles.newLecturerForm}>
                            <Text style={styles.formTitle}>Add New Lecturer</Text>
                            <TextInput
                                style={styles.emailInput}
                                value={newLecturerEmail}
                                onChangeText={(text) => {
                                    setNewLecturerEmail(text);
                                    setError(null);
                                }}
                                placeholder="Enter lecturer's email"
                                placeholderTextColor="#9ca3af"
                                keyboardType="email-address"
                                autoCapitalize="none"
                            />
                            {error && (
                                <View style={styles.errorContainer}>
                                    <Ionicons name="warning" size={20} color="#ff4444" />
                                    <Text style={styles.errorText}>{error}</Text>
                                </View>
                            )}
                            <View style={styles.formButtons}>
                                <TouchableOpacity
                                    style={[styles.formButton, styles.cancelButton]}
                                    onPress={() => {
                                        setShowNewLecturerForm(false);
                                        setNewLecturerEmail('');
                                        setError(null);
                                    }}
                                >
                                    <Text style={styles.cancelButtonText}>Cancel</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={[styles.formButton, styles.addButton]}
                                    onPress={handleAddNewLecturer}
                                >
                                    <Text style={styles.addButtonText}>Add Lecturer</Text>
                                </TouchableOpacity>
                            </View>
                        </View>
                    )}
                </View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    modalContainer: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.5)',
    },
    modalContent: {
        flex: 1,
        backgroundColor: '#18181b',
        marginTop: 100,
        borderTopLeftRadius: 20,
        borderTopRightRadius: 20,
    },
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: 16,
        borderBottomWidth: 1,
        borderBottomColor: '#23232a',
    },
    headerText: {
        fontSize: 20,
        fontWeight: 'bold',
        color: '#ffffff',
    },
    closeButton: {
        padding: 4,
    },
    searchContainer: {
        padding: 16,
    },
    searchInputContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ffffff15',
        borderRadius: 12,
        paddingHorizontal: 12,
        borderWidth: 1,
        borderColor: '#ffffff20',
    },
    searchInput: {
        flex: 1,
        height: 48,
        color: '#ffffff',
        fontSize: 16,
        marginLeft: 8,
    },
    resultsContainer: {
        flex: 1,
    },
    loadingContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    loadingText: {
        color: '#9ca3af',
        marginTop: 8,
    },
    resultsTitle: {
        fontSize: 16,
        fontWeight: '600',
        color: '#ffffff',
        marginHorizontal: 16,
        marginBottom: 8,
    },
    lecturerItem: {
        flexDirection: 'row',
        alignItems: 'center',
        padding: 12,
        marginHorizontal: 16,
        marginBottom: 8,
        backgroundColor: '#ffffff10',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#ffffff15',
    },
    lecturerAvatar: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: '#00ffd020',
        justifyContent: 'center',
        alignItems: 'center',
    },
    avatarText: {
        color: '#00ffd0',
        fontSize: 18,
        fontWeight: 'bold',
    },
    lecturerInfo: {
        marginLeft: 12,
        flex: 1,
    },
    lecturerName: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '500',
    },
    lecturerEmail: {
        color: '#9ca3af',
        fontSize: 14,
        marginTop: 2,
    },
    lecturerDepartment: {
        color: '#00ffd0',
        fontSize: 12,
        marginTop: 2,
    },
    noResults: {
        padding: 20,
        alignItems: 'center',
    },
    noResultsText: {
        color: '#9ca3af',
        fontSize: 16,
        marginBottom: 16,
    },
    addNewButton: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#00ffd020',
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#00ffd040',
    },
    addNewButtonText: {
        color: '#00ffd0',
        fontSize: 16,
        fontWeight: '600',
        marginLeft: 8,
    },
    searchPrompt: {
        color: '#9ca3af',
        textAlign: 'center',
        marginTop: 20,
    },
    newLecturerForm: {
        padding: 16,
        backgroundColor: '#1f1f23',
        borderTopWidth: 1,
        borderTopColor: '#23232a',
    },
    formTitle: {
        fontSize: 18,
        fontWeight: '600',
        color: '#ffffff',
        marginBottom: 16,
    },
    emailInput: {
        backgroundColor: '#ffffff15',
        borderRadius: 12,
        padding: 12,
        color: '#ffffff',
        borderWidth: 1,
        borderColor: '#ffffff20',
        fontSize: 16,
        marginBottom: 12,
    },
    errorContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#ff444420',
        borderRadius: 12,
        padding: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: '#ff444440',
        gap: 8,
    },
    errorText: {
        color: '#ff4444',
        fontSize: 14,
        flex: 1,
    },
    formButtons: {
        flexDirection: 'row',
        gap: 12,
    },
    formButton: {
        flex: 1,
        paddingVertical: 12,
        paddingHorizontal: 20,
        borderRadius: 12,
        alignItems: 'center',
    },
    cancelButton: {
        backgroundColor: '#ffffff20',
    },
    addButton: {
        backgroundColor: '#00ffd0',
    },
    cancelButtonText: {
        color: '#ffffff',
        fontSize: 16,
        fontWeight: '500',
    },
    addButtonText: {
        color: '#000000',
        fontSize: 16,
        fontWeight: '600',
    },
});
