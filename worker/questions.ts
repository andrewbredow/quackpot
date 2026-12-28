// The questions live only here on the server. Never import this file from
// src/, or the answers would be shipped to every phone.

import corrections from '../data/difficulty-corrections.json'
import ratings from '../data/difficulty-ratings.json'
import data from '../data/questions.json'
import { addRatings, type Corrections, type Ratings } from '../shared/ratings.ts'
import type { Question } from '../shared/types.ts'

export const questions = addRatings(data as Question[], ratings as Ratings, corrections as Corrections)
