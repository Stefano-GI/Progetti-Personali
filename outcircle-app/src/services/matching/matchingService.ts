import { User, Group, CompatibilityScore, Match } from '@types';

export class MatchingService {
  /**
   * Calcola compatibilità tra due utenti
   */
  static calculateUserCompatibility(user1: User, user2: User): CompatibilityScore {
    // 1. Interests Score (40%)
    const interestsScore = this.calculateInterestsScore(
      Array.isArray(user1.interests) ? user1.interests.map(i => i.id) : [],
      Array.isArray(user2.interests) ? user2.interests.map(i => i.id) : []
    ) * 0.4;

    // 2. Distance Score (30%)
    const distanceScore = this.calculateDistanceScore(
      user1.location,
      user2.location,
      user1.maxDistance
    ) * 0.3;

    // 3. Age Score (20%)
    const ageScore = this.calculateAgeScore(
      user1.age,
      user2.age,
      user1.preferredAgeRange
    ) * 0.2;

    // 4. Personality Score (10%)
    const personalityScore = this.calculatePersonalityScore(
      user1.personality,
      user1.socialEnergy,
      user2.personality,
      user2.socialEnergy
    ) * 0.1;

    const overall = Math.round((interestsScore + distanceScore + ageScore + personalityScore) * 100);

    const reasons = this.generateCompatibilityReasons(
      interestsScore * 100 / 0.4,
      distanceScore * 100 / 0.3,
      ageScore * 100 / 0.2,
      personalityScore * 100 / 0.1
    );

    return {
      overall,
      breakdown: {
        interests: Math.round(interestsScore * 100 / 0.4),
        distance: Math.round(distanceScore * 100 / 0.3),
        age: Math.round(ageScore * 100 / 0.2),
        personality: Math.round(personalityScore * 100 / 0.1),
      },
      reasons,
    };
  }

  /**
   * Calcola compatibilità tra utente e gruppo
   */
  static calculateGroupCompatibility(user: User, group: Group): CompatibilityScore {
    const interestsScore = this.calculateInterestsScore(
      Array.isArray(user.interests) ? user.interests.map(i => i.id) : [],
      Array.isArray(group.interests) ? group.interests.map(i => i.id) : []
    ) * 0.6;

    const distanceScore = this.calculateDistanceScore(
      user.location,
      group.location,
      user.maxDistance
    ) * 0.3;

    let ageScore = 1;
    if (group.ageRange?.min !== undefined && group.ageRange?.max !== undefined) {
      const userAge = user.age ?? 25;
      if (userAge >= group.ageRange.min && userAge <= group.ageRange.max) {
        ageScore = 1;
      } else {
        const diff = Math.min(
          Math.abs(userAge - group.ageRange.min),
          Math.abs(userAge - group.ageRange.max)
        );
        ageScore = Math.max(0, 1 - (diff / 20));
      }
    }
    ageScore *= 0.1;

    const overall = Math.round((interestsScore + distanceScore + ageScore) * 100);

    return {
      overall,
      breakdown: {
        interests: Math.round(interestsScore * 100 / 0.6),
        distance: Math.round(distanceScore * 100 / 0.3),
        age: Math.round(ageScore * 100 / 0.1),
        personality: 0,
      },
      reasons: [`${Array.isArray(group.members) ? group.members.length : 0} membri attivi`, 'Interessi compatibili'],
    };
  }

  private static calculateInterestsScore(interests1: string[], interests2: string[]): number {
    if (interests1.length === 0 || interests2.length === 0) return 0;
    const set1 = new Set(interests1);
    const set2 = new Set(interests2);
    const intersection = new Set([...set1].filter(x => set2.has(x)));
    const union = new Set([...set1, ...set2]);
    return intersection.size / union.size;
  }

  private static calculateDistanceScore(
    loc1?: { latitude: number; longitude: number },
    loc2?: { latitude: number; longitude: number },
    maxDistance: number = 50
  ): number {
    if (!loc1 || !loc2) return 0.5;
    const distance = this.calculateDistance(loc1, loc2);
    if (distance <= maxDistance) return 1 - (distance / maxDistance);
    return 0;
  }

  private static calculateDistance(
    loc1: { latitude: number; longitude: number },
    loc2: { latitude: number; longitude: number }
  ): number {
    const R = 6371;
    const dLat = this.toRadians(loc2.latitude - loc1.latitude);
    const dLon = this.toRadians(loc2.longitude - loc1.longitude);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(this.toRadians(loc1.latitude)) *
        Math.cos(this.toRadians(loc2.latitude)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  private static toRadians(degrees: number): number {
    return degrees * (Math.PI / 180);
  }

  // FIX: preferredRange è opzionale — evita crash "cannot read property min of undefined"
  private static calculateAgeScore(
    age1: number,
    age2: number,
    preferredRange?: { min: number; max: number }
  ): number {
    if (!preferredRange) return 0.5;
    const a2 = age2 ?? 25;
    if (a2 >= preferredRange.min && a2 <= preferredRange.max) return 1;
    const distFromRange = Math.min(
      Math.abs(a2 - preferredRange.min),
      Math.abs(a2 - preferredRange.max)
    );
    return Math.max(0, 1 - (distFromRange / 10));
  }

  private static calculatePersonalityScore(
    p1: string,
    energy1: string,
    p2: string,
    energy2: string
  ): number {
    let score = 0.5;
    const compatibilityMap: { [key: string]: string[] } = {
      adventurer: ['explorer', 'socializer'],
      socializer: ['adventurer', 'organizer'],
      explorer: ['adventurer', 'chill'],
      chill: ['explorer', 'organizer'],
      organizer: ['socializer', 'chill'],
    };
    if (compatibilityMap[p1]?.includes(p2)) score += 0.3;
    if (energy1 === energy2) score += 0.2;
    else if (energy1 === 'ambivert' || energy2 === 'ambivert') score += 0.1;
    return Math.min(1, score);
  }

  private static generateCompatibilityReasons(
    interests: number,
    distance: number,
    age: number,
    personality: number
  ): string[] {
    const reasons: string[] = [];
    if (interests > 70) reasons.push('Molti interessi in comune');
    else if (interests > 40) reasons.push('Alcuni interessi condivisi');
    if (distance > 80) reasons.push('Vicinissimi');
    else if (distance > 50) reasons.push('Nella tua zona');
    if (age > 80) reasons.push('Età compatibile');
    if (personality > 60) reasons.push('Personalità affine');
    if (reasons.length === 0) reasons.push("Potreste andare d'accordo");
    return reasons;
  }

  static findBestMatches(currentUser: User, allUsers: User[], limit: number = 20): Match[] {
    return allUsers
      .filter(u => u.id !== currentUser.id)
      .map(user => ({
        id: `${currentUser.id}_${user.id}_${Date.now()}`,
        userId: currentUser.id,
        targetId: user.id,
        targetType: 'user' as const,
        compatibility: this.calculateUserCompatibility(currentUser, user),
        status: 'suggested' as const,
        createdAt: new Date(),
      }))
      .filter(m => m.compatibility.overall >= 30)
      .sort((a, b) => b.compatibility.overall - a.compatibility.overall)
      .slice(0, limit);
  }

  static findBestGroups(currentUser: User, allGroups: Group[], limit: number = 15): Match[] {
    return allGroups
      .filter(g => !(Array.isArray(g.members) && g.members.includes(currentUser.id)) && g.isActive)
      .map(group => ({
        id: `${currentUser.id}_${group.id}_${Date.now()}`,
        userId: currentUser.id,
        targetId: group.id,
        targetType: 'group' as const,
        compatibility: this.calculateGroupCompatibility(currentUser, group),
        status: 'suggested' as const,
        createdAt: new Date(),
      }))
      .filter(m => m.compatibility.overall >= 30)
      .sort((a, b) => b.compatibility.overall - a.compatibility.overall)
      .slice(0, limit);
  }
}