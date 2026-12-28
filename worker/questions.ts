// The questions live only here on the server. Never import this file from
// src/, or the answers would be shipped to every phone.

import data from '../data/questions.json'
import type { Question } from '../shared/types.ts'

export const questions = data as Question[]
